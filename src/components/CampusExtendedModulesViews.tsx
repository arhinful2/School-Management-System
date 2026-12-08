import React, { useCallback, useEffect, useMemo, useState } from 'react';
import jsPDF from 'jspdf';
import QRCode from 'qrcode';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Award,
  BarChart3,
  Building,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Contact2,
  Link2,
  LogOut,
  Pencil,
  Plus,
  Printer,
  Search,
  Shield,
  ShoppingBag,
  Sparkles,
  Star,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { api } from '../api';
import { Avatar } from './Avatar';
import { Modal } from './Modal';
import { TablePagination } from './TablePagination';
import { resolveImageForPdf, drawFallbackSchoolCrest } from '../utils/schoolPdf';
import type {
  CanteenDailyPerformance,
  CanteenItem,
  CanteenSale,
  ClubMembership,
  GraduationCandidateItem,
  GraduationCertificateItem,
  GraduationTemplateKey,
  ParentDirectoryEntry,
  School,
  SchoolClub,
  SchoolDepartment,
  Student,
  Teacher,
  VisitorPass,
} from '../types';

/* ============================================================================
 * 1. CANTEEN & CAFETERIA POS VIEW
 * ============================================================================ */
const PICKUP_TIME_SLOTS = [
  '07:45 AM · Breakfast Window',
  '10:15 AM · Morning Break',
  '12:30 PM · First Lunch',
  '01:15 PM · Second Lunch',
  '04:30 PM · Supper Window',
];

type CanteenStatusGroup = 'Pending' | 'Prepared' | 'Picked Up';

function getCanteenStatusMeta(status?: string): {
  key: CanteenStatusGroup;
  label: CanteenStatusGroup;
  sublabel: string;
  badgeClass: string;
} {
  if (status === 'Pending' || status === 'Preparing') {
    return {
      key: 'Pending',
      label: 'Pending',
      sublabel: 'Preparing in kitchen',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }
  if (status === 'Prepared' || status === 'Ready for Pickup') {
    return {
      key: 'Prepared',
      label: 'Prepared',
      sublabel: 'Ready for pickup',
      badgeClass: 'bg-[#faf8f3] text-[#047857] border-emerald-300',
    };
  }
  return {
    key: 'Picked Up',
    label: 'Picked Up',
    sublabel: 'Collected / Completed',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  };
}

export function CanteenView({
  isStudentOrParent,
  canCreate,
  canEdit,
  canDelete,
  currentUser,
}: {
  isStudentOrParent: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  currentUser?: {
    userId: number;
    fullName: string;
    linkedStudentId: number | null;
    linkedStudentIds: number[];
  };
}) {
  const [tab, setTab] = useState<'order' | 'menu' | 'log'>('order');
  const [items, setItems] = useState<CanteenItem[]>([]);
  const [sales, setSales] = useState<CanteenSale[]>([]);
  const [salesPage, setSalesPage] = useState(1);
  const [salesLimit, setSalesLimit] = useState(20);
  const [salesTotal, setSalesTotal] = useState(0);
  const [salesTotalPages, setSalesTotalPages] = useState(1);
  const [salesSummary, setSalesSummary] = useState({ totalAll: 0, totalPortions: 0, activePreorders: 0, todayRevenue: 0 });
  const [dailyPerf, setDailyPerf] = useState<CanteenDailyPerformance | null>(null);
  const [chartMode, setChartMode] = useState<'transactions' | 'revenue'>('transactions');
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [slotFilter, setSlotFilter] = useState<'All' | 'Specials' | 'Breakfast' | 'Break' | 'Lunch' | 'Supper'>('All');
  const [logStatusFilter, setLogStatusFilter] = useState<'All' | CanteenStatusGroup>('All');
  const [logTypeFilter, setLogTypeFilter] = useState<'All' | 'Pre-order' | 'Counter POS'>('All');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Admin Menu & Daily Specials Configuration Modal State
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<CanteenItem | null>(null);
  const [itemForm, setItemForm] = useState({
    item_code: '',
    name: '',
    category: 'Hot Meal',
    meal_slot: 'Lunch',
    unit_price: '15',
    available_qty: '40',
    dietary_tag: 'Standard',
    status: 'Available' as CanteenItem['status'],
    is_special: false,
    special_note: '',
  });
  const [saving, setSaving] = useState(false);

  // Order Tray / Student Pre-order / Counter POS Cart State
  const [cart, setCart] = useState<Record<number, number>>({});
  const [orderType, setOrderType] = useState<'Pre-order' | 'Counter POS'>(
    isStudentOrParent ? 'Pre-order' : 'Counter POS'
  );
  const [pickupSlot, setPickupSlot] = useState<string>(PICKUP_TIME_SLOTS[2]);
  const [customPickupTime, setCustomPickupTime] = useState<string>('12:30');
  const [pickupNotes, setPickupNotes] = useState<string>('');
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    currentUser?.linkedStudentId ? String(currentUser.linkedStudentId) : ''
  );
  const [walkInBuyer, setWalkInBuyer] = useState('');
  const [paymentMethod, setPaymentMethod] = useState(isStudentOrParent ? 'Mobile Money' : 'Cash');
  const [submittingOrder, setSubmittingOrder] = useState(false);

  const loadStaticData = useCallback(async () => {
    try {
      const [menuList, perfData, studentList] = await Promise.all([
        api.getCanteenItems(),
        api.getCanteenDailyPerformance().catch(() => null),
        api.getStudents().catch(() => [] as Student[]),
      ]);
      setItems(menuList);
      setDailyPerf(perfData);
      setStudents(studentList);
      if (isStudentOrParent && studentList.length > 0 && !selectedStudentId) {
        setSelectedStudentId(String(studentList[0].id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load canteen menu');
    }
  }, [isStudentOrParent, selectedStudentId]);

  const loadSales = useCallback(async () => {
    try {
      const res = await api.getCanteenSalesPaginated({
        q: search,
        status: logStatusFilter,
        order_type: logTypeFilter,
        page: salesPage,
        limit: salesLimit,
      });
      setSales(res.items || []);
      setSalesTotal(res.total || 0);
      setSalesTotalPages(res.totalPages || 1);
      if (res.summary) {
        setSalesSummary({
          totalAll: Number(res.summary.totalAll || 0),
          totalPortions: Number(res.summary.totalPortions || 0),
          activePreorders: Number(res.summary.activePreorders || 0),
          todayRevenue: Number(res.summary.todayRevenue || 0),
        });
      }
    } catch {
      // ignore if restricted
    }
  }, [search, logStatusFilter, logTypeFilter, salesPage, salesLimit]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      await Promise.all([loadStaticData(), loadSales()]);
    } finally {
      setLoading(false);
    }
  }, [loadStaticData, loadSales]);

  useEffect(() => {
    loadStaticData().finally(() => setLoading(false));
  }, [loadStaticData]);

  useEffect(() => {
    const t = setTimeout(() => {
      loadSales();
    }, 150);
    return () => clearTimeout(t);
  }, [loadSales]);

  const today = new Date().toISOString().slice(0, 10);
  const todayRevenue = useMemo(() => {
    if (dailyPerf && !isStudentOrParent) return dailyPerf.todayRevenue;
    return salesSummary.todayRevenue;
  }, [dailyPerf, isStudentOrParent, salesSummary.todayRevenue]);

  const totalPortionsDeducted = salesSummary.totalPortions;
  const lowStockCount = useMemo(
    () => items.filter((i) => Number(i.available_qty || 0) <= 10).length,
    [items]
  );
  const pendingOrdersCount = salesSummary.activePreorders;
  const dailySpecials = useMemo(
    () => items.filter((i) => Boolean(i.is_special)),
    [items]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((i) => {
      if (slotFilter === 'Specials' && !i.is_special) return false;
      if (slotFilter !== 'All' && slotFilter !== 'Specials' && i.meal_slot !== slotFilter) return false;
      if (!q) return true;
      return (
        i.name.toLowerCase().includes(q) ||
        i.item_code.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q) ||
        (i.dietary_tag || '').toLowerCase().includes(q) ||
        (i.special_note || '').toLowerCase().includes(q)
      );
    });
  }, [items, search, slotFilter]);

  const filteredSales = sales;

  const cartLines = useMemo(() => {
    return Object.entries(cart)
      .map(([idStr, qty]) => {
        const item = items.find((i) => i.id === Number(idStr));
        if (!item || qty <= 0) return null;
        return {
          item,
          quantity: Math.min(qty, Math.max(0, Number(item.available_qty || 0))),
          lineTotal: Number(item.unit_price || 0) * Math.min(qty, Math.max(0, Number(item.available_qty || 0))),
        };
      })
      .filter((x): x is { item: CanteenItem; quantity: number; lineTotal: number } => Boolean(x && x.quantity > 0));
  }, [cart, items]);

  const cartTotalAmount = useMemo(
    () => cartLines.reduce((sum, l) => sum + l.lineTotal, 0),
    [cartLines]
  );
  const cartTotalPortions = useMemo(
    () => cartLines.reduce((sum, l) => sum + l.quantity, 0),
    [cartLines]
  );

  const resolvedPickupLabel =
    pickupSlot === 'custom'
      ? `${customPickupTime || '12:30'} · Custom Pickup`
      : pickupSlot;

  const adjustCartQty = (item: CanteenItem, delta: number) => {
    setCart((prev) => {
      const current = prev[item.id] || 0;
      const maxAvail = Math.max(0, Number(item.available_qty || 0));
      const next = Math.max(0, Math.min(maxAvail, current + delta));
      const copy = { ...prev };
      if (next <= 0) {
        delete copy[item.id];
      } else {
        copy[item.id] = next;
      }
      return copy;
    });
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cartLines.length === 0) return;
    const effectiveOrderType: 'Pre-order' | 'Counter POS' = isStudentOrParent ? 'Pre-order' : orderType;
    if (effectiveOrderType === 'Pre-order' && pickupSlot === 'custom' && !customPickupTime) {
      setError('Please select a custom pickup time for your pre-order.');
      return;
    }
    setSubmittingOrder(true);
    setError(null);
    setNotice(null);
    try {
      const targetStudent = students.find((s) => String(s.id) === selectedStudentId);
      const res = await api.createCanteenSale({
        items: cartLines.map((l) => ({ item_id: l.item.id, quantity: l.quantity })),
        student_id: selectedStudentId ? Number(selectedStudentId) : currentUser?.linkedStudentId || null,
        buyer_label: targetStudent
          ? `${targetStudent.first_name} ${targetStudent.last_name}`
          : walkInBuyer.trim() || (isStudentOrParent ? currentUser?.fullName || 'Student' : 'Walk-in Buyer'),
        payment_method: paymentMethod,
        order_type: effectiveOrderType,
        pickup_time: effectiveOrderType === 'Pre-order' ? resolvedPickupLabel : undefined,
        pickup_notes: effectiveOrderType === 'Pre-order' ? pickupNotes.trim() : undefined,
      });
      const ticketCode = 'pickup_code' in res ? res.pickup_code : '';
      setCart({});
      setWalkInBuyer('');
      setPickupNotes('');
      setNotice(
        effectiveOrderType === 'Pre-order'
          ? `Pre-order confirmed (${cartTotalPortions} portion${cartTotalPortions > 1 ? 's' : ''} · GH₵ ${cartTotalAmount.toFixed(2)}). Pickup Ticket: ${ticketCode || 'Assigned'} at ${resolvedPickupLabel}.`
          : `POS sale completed (${cartTotalPortions} portion${cartTotalPortions > 1 ? 's' : ''} · GH₵ ${cartTotalAmount.toFixed(2)}). Inventory deducted automatically.`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to place canteen order');
    } finally {
      setSubmittingOrder(false);
    }
  };

  const openAddItem = (presetSpecial = false) => {
    setEditingItem(null);
    setItemForm({
      item_code: `CAN-${String(items.length + 1).padStart(2, '0')}`,
      name: '',
      category: 'Hot Meal',
      meal_slot: 'Lunch',
      unit_price: '15',
      available_qty: '40',
      dietary_tag: 'Standard',
      status: 'Available',
      is_special: presetSpecial,
      special_note: presetSpecial ? "Chef's Today Special" : '',
    });
    setItemModalOpen(true);
  };

  const openEditItem = (item: CanteenItem) => {
    setEditingItem(item);
    setItemForm({
      item_code: item.item_code || '',
      name: item.name,
      category: item.category || 'Hot Meal',
      meal_slot: item.meal_slot || 'Lunch',
      unit_price: String(item.unit_price),
      available_qty: String(item.available_qty),
      dietary_tag: item.dietary_tag || 'Standard',
      status: item.status || 'Available',
      is_special: Boolean(item.is_special),
      special_note: item.special_note || '',
    });
    setItemModalOpen(true);
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const qty = Math.max(0, Number(itemForm.available_qty || 0));
      const payload: Partial<CanteenItem> = {
        item_code: itemForm.item_code.trim().toUpperCase(),
        name: itemForm.name.trim(),
        category: itemForm.category.trim() || 'Hot Meal',
        meal_slot: itemForm.meal_slot,
        unit_price: Number(itemForm.unit_price || 0),
        available_qty: qty,
        dietary_tag: itemForm.dietary_tag.trim() || 'Standard',
        status: qty === 0 && itemForm.status === 'Available' ? 'Sold Out' : itemForm.status,
        is_special: itemForm.is_special ? 1 : 0,
        special_note: itemForm.is_special ? itemForm.special_note.trim() : '',
      };
      if (editingItem) {
        await api.updateCanteenItem(editingItem.id, payload);
        setNotice(`Updated menu item "${payload.name}".`);
      } else {
        await api.createCanteenItem(payload);
        setNotice(
          itemForm.is_special
            ? `Added "${payload.name}" as a Daily Special.`
            : `Added "${payload.name}" to the daily menu.`
        );
      }
      setItemModalOpen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save menu item');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleSpecial = async (item: CanteenItem) => {
    try {
      const nextSpecial = item.is_special ? 0 : 1;
      await api.updateCanteenItem(item.id, {
        is_special: nextSpecial,
        special_note: nextSpecial ? item.special_note || "Today's Chef Special" : '',
      });
      setNotice(
        nextSpecial
          ? `Marked "${item.name}" as a Today's Daily Special.`
          : `Removed Daily Special highlight from "${item.name}".`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update Daily Special status');
    }
  };

  const handleQuickRestock = async (item: CanteenItem, addQty = 10) => {
    try {
      const nextQty = Number(item.available_qty || 0) + addQty;
      await api.updateCanteenItem(item.id, {
        available_qty: nextQty,
        status: item.status === 'Sold Out' ? 'Available' : item.status,
      });
      setNotice(`Restocked "${item.name}" (+${addQty} portions → ${nextQty} available).`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to restock menu item');
    }
  };

  const handleDeleteItem = async (item: CanteenItem) => {
    try {
      await api.deleteCanteenItem(item.id);
      setNotice(`Removed "${item.name}" from menu.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove menu item');
    }
  };

  const handleUpdateOrderStatus = async (
    sale: CanteenSale,
    nextStatus: 'Pending' | 'Preparing' | 'Prepared' | 'Ready for Pickup' | 'Picked Up' | 'Completed'
  ) => {
    try {
      await api.updateCanteenSaleStatus(sale.id, nextStatus);
      setNotice(`Order #${sale.id} marked as ${getCanteenStatusMeta(nextStatus).label}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update order status');
    }
  };

  const handleVoidSale = async (sale: CanteenSale) => {
    try {
      const res = await api.deleteCanteenSale(sale.id);
      setNotice(
        res.stock_restored
          ? `${isStudentOrParent ? 'Cancelled pre-order' : 'Voided transaction'} #${sale.id} and restored ${sale.quantity} portion(s) back to menu stock.`
          : `Voided transaction #${sale.id}.`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to void sale');
    }
  };

  const exportLogCsv = async () => {
    const allSales = await api
      .getCanteenSales({ q: search, status: logStatusFilter, order_type: logTypeFilter })
      .catch(() => filteredSales);
    const header = [
      'Order ID',
      'Order Type',
      'Pickup Ticket',
      'Pickup Time',
      'Date/Time',
      'Meal Item',
      'Buyer',
      'Student Code',
      'Quantity',
      'Unit Price (GHS)',
      'Total (GHS)',
      'Payment Method',
      'Inventory Deduction',
      'Status',
      'Processed By',
    ];
    const rows = allSales.map((s) => [
      `#${s.id}`,
      s.order_type || 'Counter POS',
      s.pickup_code || '',
      s.pickup_time || 'Immediate Counter',
      s.sold_at,
      s.item_name,
      s.buyer_label || s.student_name || 'Walk-in',
      s.student_code || '',
      String(s.quantity),
      Number(s.unit_price || 0).toFixed(2),
      Number(s.total_amount || 0).toFixed(2),
      s.payment_method,
      s.inventory_note || `-${s.quantity} portion(s)`,
      getCanteenStatusMeta(s.order_status).label,
      s.served_by || 'Canteen Desk',
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `canteen-sales-inventory-log-${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const chartSeries = useMemo(() => {
    if (dailyPerf?.series && dailyPerf.series.length > 0) {
      return dailyPerf.series;
    }
    return Array.from({ length: 11 }, (_, idx) => {
      const h = idx + 7;
      return {
        hour: h,
        label: `${String(h).padStart(2, '0')}:00`,
        transactions: 0,
        portions: 0,
        revenue: 0,
        preorders: 0,
        counterSales: 0,
      };
    });
  }, [dailyPerf]);

  return (
    <div className="space-y-6">
      {error && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="text-xs font-semibold underline">
            Dismiss
          </button>
        </div>
      )}
      {notice && (
        <div className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-xs font-semibold underline">
            Dismiss
          </button>
        </div>
      )}

      {/* KPI Metrics Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-medium">
            <UtensilsCrossed className="w-4 h-4 stroke-[1.75] text-slate-700" />
            Daily Menu &amp; Specials
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
            {items.length}
            {dailySpecials.length > 0 && (
              <span className="ml-2 text-xs font-semibold text-amber-700">· {dailySpecials.length} special</span>
            )}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-medium">
            <ShoppingBag className="w-4 h-4 stroke-[1.75] text-slate-700" />
            {isStudentOrParent ? 'My Total Orders' : "Today's POS Revenue"}
          </div>
          <p className="mt-1.5 text-2xl font-bold text-[#047857] tabular-nums">
            {isStudentOrParent
              ? salesSummary.totalAll
              : `GH₵ ${todayRevenue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-medium">
            <ClipboardCheck className="w-4 h-4 stroke-[1.75] text-slate-700" />
            Portions Deducted
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">{totalPortionsDeducted}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-medium">
            <Clock className="w-4 h-4 stroke-[1.75] text-slate-700" />
            {isStudentOrParent ? 'Active Pre-orders' : 'Scheduled / Low Stock'}
          </div>
          <p
            className={`mt-1.5 text-2xl font-bold tabular-nums ${
              isStudentOrParent
                ? pendingOrdersCount > 0
                  ? 'text-[#047857]'
                  : 'text-slate-900'
                : lowStockCount > 0
                ? 'text-amber-700'
                : 'text-slate-900'
            }`}
          >
            {isStudentOrParent ? pendingOrdersCount : `${pendingOrdersCount} / ${lowStockCount}`}
          </p>
        </div>
      </div>

      {/* Daily Sales Performance Chart (Recharts) */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-[#faf8f3] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <BarChart3 className="w-4 h-4 text-[#047857] mt-0.5 shrink-0" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Daily Sales &amp; Pre-Order Performance ({dailyPerf?.date || today})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                Hourly transactions processed today · {dailyPerf?.todayTransactions ?? sales.length} orders ·{' '}
                {dailyPerf?.todayPreorders ?? 0} pre-orders · Peak hour: {dailyPerf?.peakHour || '—'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg self-start lg:self-auto">
            <button
              type="button"
              onClick={() => setChartMode('transactions')}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                chartMode === 'transactions' ? 'bg-[#047857] text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Transactions &amp; Pre-orders
            </button>
            <button
              type="button"
              onClick={() => setChartMode('revenue')}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                chartMode === 'revenue' ? 'bg-[#047857] text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Hourly Revenue (GH₵)
            </button>
          </div>
        </div>

        <div className="p-5">
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              {chartMode === 'transactions' ? (
                <BarChart data={chartSeries} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} axisLine={{ stroke: '#cbd5e1' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} axisLine={{ stroke: '#cbd5e1' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      borderColor: '#e2e8f0',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar
                    dataKey="counterSales"
                    name="Counter POS Orders"
                    stackId="orders"
                    fill="#047857"
                    radius={[0, 0, 0, 0]}
                  />
                  <Bar
                    dataKey="preorders"
                    name="Student Pre-orders"
                    stackId="orders"
                    fill="#d97706"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="portions"
                    name="Portions Served"
                    fill="#94a3b8"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              ) : (
                <AreaChart data={chartSeries} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} axisLine={{ stroke: '#cbd5e1' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#475569' }} axisLine={{ stroke: '#cbd5e1' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      borderColor: '#e2e8f0',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    name="Hourly Revenue (GH₵)"
                    stroke="#047857"
                    fill="#047857"
                    fillOpacity={0.14}
                    strokeWidth={2.5}
                  />
                </AreaChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Main Navigation & Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-[#faf8f3] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('order')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === 'order' ? 'bg-[#047857] text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {isStudentOrParent ? 'Pre-Order Meals' : 'Pre-Order & Counter POS'}
            </button>
            {!isStudentOrParent && (
              <button
                type="button"
                onClick={() => setTab('menu')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  tab === 'menu' ? 'bg-[#047857] text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Daily Menu Config ({items.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => setTab('log')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === 'log' ? 'bg-[#047857] text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {isStudentOrParent ? `My Order History (${salesSummary.totalAll})` : `Sales & Inventory Log (${salesSummary.totalAll})`}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setSalesPage(1);
                }}
                placeholder="Search meal, ticket, buyer..."
                className="pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#047857]/20"
              />
            </div>
            {!isStudentOrParent && canCreate && (
              <>
                <button
                  type="button"
                  onClick={() => openAddItem(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 hover:bg-[#faf8f3] text-slate-900 rounded-lg whitespace-nowrap shrink-0"
                >
                  <Star className="w-3.5 h-3.5 text-amber-600" /> Add Daily Specials
                </button>
                {tab === 'menu' && (
                  <button
                    type="button"
                    onClick={() => openAddItem(false)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#047857] hover:bg-[#065f46] text-white rounded-lg whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Daily Meal
                  </button>
                )}
              </>
            )}
            {tab === 'log' && filteredSales.length > 0 && (
              <button
                type="button"
                onClick={exportLogCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-300 bg-white hover:bg-[#faf8f3] text-slate-800 rounded-lg whitespace-nowrap shrink-0"
              >
                Export CSV
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading canteen &amp; cafeteria records...</div>
        ) : tab === 'order' ? (
          /* TAB 1: STUDENT PRE-ORDER SYSTEM & COUNTER POS CHECKOUT */
          <div className="p-5 space-y-5">
            {dailySpecials.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-[#faf8f3] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Star className="w-4 h-4 text-amber-600" />
                    <h4 className="text-sm font-bold text-slate-900">Today&apos;s Daily Specials</h4>
                  </div>
                  <span className="text-xs text-slate-500">
                    Limited kitchen batches featured for pre-order &amp; pickup today
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {dailySpecials.map((sp) => {
                    const available = sp.status === 'Available' && Number(sp.available_qty) > 0;
                    const inCart = cart[sp.id] || 0;
                    return (
                      <div
                        key={`sp-${sp.id}`}
                        className="bg-white border border-slate-200 rounded-lg p-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-amber-700">
                            Daily Special · {sp.meal_slot}
                          </p>
                          <p className="text-sm font-semibold text-slate-900 truncate">{sp.name}</p>
                          <p className="text-xs text-slate-500 truncate">
                            {sp.special_note || sp.dietary_tag || 'Chef choice'} ·{' '}
                            <span className="font-semibold text-[#047857] tabular-nums">
                              GH₵ {Number(sp.unit_price || 0).toFixed(2)}
                            </span>
                          </p>
                        </div>
                        {available ? (
                          <button
                            type="button"
                            onClick={() => adjustCartQty(sp, 1)}
                            disabled={inCart >= sp.available_qty}
                            className="px-2.5 py-1.5 text-xs font-semibold bg-[#047857] hover:bg-[#065f46] text-white rounded-md whitespace-nowrap shrink-0 disabled:opacity-40"
                          >
                            {inCart > 0 ? `+1 (${inCart})` : '+ Add'}
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400 shrink-0">Sold out</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-[#faf8f3] border border-slate-200 rounded-lg">
                {(['All', 'Specials', 'Breakfast', 'Break', 'Lunch', 'Supper'] as const).map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setSlotFilter(slot)}
                    className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      slotFilter === slot ? 'bg-white text-[#047857] border border-slate-200' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {slot}
                  </button>
                ))}
              </div>
              <p className="text-xs text-slate-500">
                Select meals and choose your pickup time below. Inventory updates live on confirmation.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
              {/* Menu Cards Grid */}
              <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
                {filteredItems.length === 0 ? (
                  <div className="sm:col-span-2 py-12 text-center border border-dashed border-slate-200 rounded-xl bg-[#faf8f3]">
                    <p className="text-sm font-medium text-slate-700">No meals available for this slot or search filter.</p>
                  </div>
                ) : (
                  filteredItems.map((item) => {
                    const inCart = cart[item.id] || 0;
                    const available = item.status === 'Available' && Number(item.available_qty) > 0;
                    const lowStock = Number(item.available_qty) > 0 && Number(item.available_qty) <= 10;
                    return (
                      <div
                        key={item.id}
                        className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
                          inCart > 0 ? 'border-[#047857] bg-[#faf8f3]' : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                            <span>
                              {item.meal_slot} · {item.category}
                              {Boolean(item.is_special) && (
                                <span className="ml-1.5 font-semibold text-amber-700">· Daily Special</span>
                              )}
                            </span>
                            <span className="font-mono text-[11px]">{item.item_code}</span>
                          </div>
                          <h4 className="text-base font-semibold text-slate-900 leading-snug">{item.name}</h4>
                          <p className="text-xs text-slate-500">
                            Dietary: <span className="font-medium text-slate-700">{item.dietary_tag || 'Standard'}</span>
                            {item.special_note ? ` · ${item.special_note}` : ''}
                          </p>
                        </div>

                        <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                          <div>
                            <p className="text-base font-bold text-[#047857] tabular-nums">
                              GH₵ {Number(item.unit_price || 0).toFixed(2)}
                            </p>
                            <p
                              className={`text-xs font-medium tabular-nums ${
                                !available ? 'text-rose-600' : lowStock ? 'text-amber-700' : 'text-slate-500'
                              }`}
                            >
                              {item.status === 'Paused'
                                ? 'Paused by kitchen'
                                : available
                                ? `${item.available_qty} portions left`
                                : 'Sold out'}
                            </p>
                          </div>

                          {available ? (
                            inCart > 0 ? (
                              <div className="inline-flex items-center gap-1.5 bg-white border border-slate-300 rounded-lg p-1">
                                <button
                                  type="button"
                                  onClick={() => adjustCartQty(item, -1)}
                                  className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-slate-100 text-slate-800 font-bold"
                                  aria-label={`Decrease ${item.name}`}
                                >
                                  −
                                </button>
                                <span className="w-6 text-center text-xs font-bold tabular-nums text-slate-900">
                                  {inCart}
                                </span>
                                <button
                                  type="button"
                                  disabled={inCart >= item.available_qty}
                                  onClick={() => adjustCartQty(item, 1)}
                                  className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-slate-100 text-slate-800 font-bold disabled:opacity-40"
                                  aria-label={`Increase ${item.name}`}
                                >
                                  +
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => adjustCartQty(item, 1)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#047857] hover:bg-[#065f46] text-white rounded-lg whitespace-nowrap shrink-0"
                              >
                                <Plus className="w-3.5 h-3.5" /> Add
                              </button>
                            )
                          ) : (
                            <span className="text-xs font-semibold text-slate-400">Unavailable</span>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Pre-Order & Pickup Checkout Sidebar */}
              <form
                onSubmit={handleCheckout}
                className="bg-[#faf8f3] border border-slate-200 rounded-xl p-5 space-y-4 lg:sticky lg:top-20"
              >
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">
                      {isStudentOrParent || orderType === 'Pre-order'
                        ? 'Meal Pre-Order & Pickup'
                        : 'POS Counter Checkout'}
                    </h4>
                    <p className="text-xs text-slate-500">
                      {cartTotalPortions} portion{cartTotalPortions === 1 ? '' : 's'} selected
                    </p>
                  </div>
                  {cartLines.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setCart({})}
                      className="text-xs font-semibold text-slate-500 hover:text-rose-600"
                    >
                      Clear
                    </button>
                  )}
                </div>

                {!isStudentOrParent && (
                  <div className="grid grid-cols-2 gap-1 p-1 bg-white border border-slate-200 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setOrderType('Counter POS')}
                      className={`py-1.5 text-xs font-semibold rounded-md transition-colors ${
                        orderType === 'Counter POS' ? 'bg-[#047857] text-white' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Counter POS
                    </button>
                    <button
                      type="button"
                      onClick={() => setOrderType('Pre-order')}
                      className={`py-1.5 text-xs font-semibold rounded-md transition-colors ${
                        orderType === 'Pre-order' ? 'bg-[#047857] text-white' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Pre-order Pickup
                    </button>
                  </div>
                )}

                {cartLines.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500">
                    Click &quot;Add&quot; on any available meal card to begin your order.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 bg-white border border-slate-200 rounded-lg px-3">
                    {cartLines.map(({ item, quantity, lineTotal }) => (
                      <div key={item.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 truncate">{item.name}</p>
                          <p className="text-slate-500 tabular-nums">
                            {quantity} × GH₵ {Number(item.unit_price).toFixed(2)}
                          </p>
                        </div>
                        <span className="font-bold text-slate-900 tabular-nums shrink-0">
                          GH₵ {lineTotal.toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-3">
                  {(isStudentOrParent || orderType === 'Pre-order') && (
                    <div className="space-y-2">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Scheduled Pickup Time *
                        </label>
                        <select
                          value={pickupSlot}
                          onChange={(e) => setPickupSlot(e.target.value)}
                          className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                        >
                          {PICKUP_TIME_SLOTS.map((slot) => (
                            <option key={slot} value={slot}>
                              {slot}
                            </option>
                          ))}
                          <option value="custom">Choose Custom Time...</option>
                        </select>
                      </div>
                      {pickupSlot === 'custom' && (
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Exact Pickup Time</label>
                          <input
                            type="time"
                            required
                            value={customPickupTime}
                            onChange={(e) => setCustomPickupTime(e.target.value)}
                            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg font-mono"
                          />
                        </div>
                      )}
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Pickup / Dietary Note (Optional)
                        </label>
                        <input
                          value={pickupNotes}
                          onChange={(e) => setPickupNotes(e.target.value)}
                          placeholder="e.g. Less pepper, express window"
                          className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>
                  )}

                  {students.length > 0 && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {isStudentOrParent ? 'Student Account' : 'Student (Optional)'}
                      </label>
                      <select
                        value={selectedStudentId}
                        onChange={(e) => setSelectedStudentId(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                      >
                        {!isStudentOrParent && <option value="">Walk-in / Staff / Visitor</option>}
                        {students.map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.student_code} — {st.first_name} {st.last_name} ({st.grade_level})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {!isStudentOrParent && !selectedStudentId && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Buyer Name</label>
                      <input
                        value={walkInBuyer}
                        onChange={(e) => setWalkInBuyer(e.target.value)}
                        placeholder="Walk-in / Staff name"
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Method</label>
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                    >
                      {!isStudentOrParent && <option value="Cash">Cash (Counter)</option>}
                      <option value="Mobile Money">Mobile Money (MTN / Telecel)</option>
                      <option value="Canteen Meal Card">Canteen Meal Card</option>
                      <option value="School Wallet">Student Prepaid Wallet</option>
                      {!isStudentOrParent && <option value="Staff Credit">Staff Credit</option>}
                    </select>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-200 space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span>Inventory Stock Impact</span>
                    <span className="font-semibold tabular-nums">−{cartTotalPortions} portion(s)</span>
                  </div>
                  <div className="flex items-center justify-between text-sm font-bold text-slate-900">
                    <span>Order Total</span>
                    <span className="text-lg text-[#047857] tabular-nums">GH₵ {cartTotalAmount.toFixed(2)}</span>
                  </div>
                  <button
                    type="submit"
                    disabled={cartLines.length === 0 || submittingOrder}
                    className="w-full py-2.5 px-4 text-xs font-semibold bg-[#047857] hover:bg-[#065f46] text-white rounded-lg disabled:opacity-50 transition-colors"
                  >
                    {submittingOrder
                      ? 'Confirming Order...'
                      : isStudentOrParent || orderType === 'Pre-order'
                      ? 'Confirm Meal Pre-Order'
                      : 'Complete POS Checkout'}
                  </button>
                </div>
              </form>
            </div>

            {/* STUDENT / PARENT: MY ORDER HISTORY SECTION */}
            {isStudentOrParent && (
              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 bg-[#faf8f3] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <ShoppingBag className="w-4 h-4 text-[#047857]" />
                      My Order History
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Track past canteen orders and scheduled meal pre-orders across Pending, Prepared, and Picked Up statuses.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg">
                    {(['All', 'Pending', 'Prepared', 'Picked Up'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => {
                          setLogStatusFilter(st);
                          setSalesPage(1);
                        }}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          logStatusFilter === st
                            ? 'bg-[#047857] text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredSales.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    {sales.length === 0
                      ? 'No past canteen transactions yet. Select a meal above to place your first pre-order.'
                      : 'No orders match the selected status or search filter.'}
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {filteredSales.map((order) => {
                      const statusMeta = getCanteenStatusMeta(order.order_status);
                      const formattedTime = order.sold_at
                        ? new Date(
                            order.sold_at.replace(' ', 'T') + (order.sold_at.includes('Z') ? '' : 'Z')
                          ).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
                        : 'Today';
                      return (
                        <div
                          key={`history-${order.id}`}
                          className="p-4 sm:px-5 hover:bg-[#faf8f3]/70 flex flex-col md:flex-row md:items-center justify-between gap-4"
                        >
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-bold text-slate-900">#{order.id}</span>
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-md border ${statusMeta.badgeClass}`}
                              >
                                {statusMeta.key === 'Picked Up' ? (
                                  <CheckCircle2 className="w-3 h-3" />
                                ) : statusMeta.key === 'Prepared' ? (
                                  <ShoppingBag className="w-3 h-3" />
                                ) : (
                                  <Clock className="w-3 h-3" />
                                )}
                                {statusMeta.label}
                              </span>
                              <span className="text-xs text-slate-500">{statusMeta.sublabel}</span>
                              {order.pickup_code && (
                                <span className="font-mono text-xs font-semibold text-[#047857] bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                                  Ticket: {order.pickup_code}
                                </span>
                              )}
                            </div>

                            <p className="text-sm font-semibold text-slate-900">
                              {order.item_name}{' '}
                              <span className="font-normal text-slate-600 tabular-nums">
                                ({order.quantity} × GH₵ {Number(order.unit_price || 0).toFixed(2)})
                              </span>
                            </p>

                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                              <span>Placed: {formattedTime}</span>
                              <span>Type: {order.order_type || 'Pre-order'}</span>
                              <span>
                                Pickup: <strong className="text-slate-700">{order.pickup_time || 'Immediate Counter'}</strong>
                              </span>
                              <span>Payment: {order.payment_method}</span>
                              {order.pickup_notes && <span className="italic">Note: &quot;{order.pickup_notes}&quot;</span>}
                            </div>
                          </div>

                          <div className="flex items-center justify-between md:justify-end gap-3 shrink-0">
                            <div className="text-left md:text-right">
                              <p className="text-xs text-slate-500">Order Total</p>
                              <p className="text-base font-bold text-[#047857] tabular-nums">
                                GH₵ {Number(order.total_amount || 0).toFixed(2)}
                              </p>
                            </div>
                            {statusMeta.key === 'Pending' && (
                              <button
                                type="button"
                                onClick={() => handleVoidSale(order)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-rose-200 text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg whitespace-nowrap"
                              >
                                <Trash2 className="w-3.5 h-3.5" /> Cancel
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
                <TablePagination
                  page={salesPage}
                  limit={salesLimit}
                  total={salesTotal}
                  totalPages={salesTotalPages}
                  onPageChange={setSalesPage}
                  onLimitChange={(nextLimit) => {
                    setSalesLimit(nextLimit);
                    setSalesPage(1);
                  }}
                  noun="orders"
                />
              </div>
            )}
          </div>
        ) : tab === 'menu' && !isStudentOrParent ? (
          /* TAB 2: ADMIN DAILY MENU & SPECIALS CONFIGURATION */
          <div className="overflow-x-auto">
            <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-white">
              <div className="flex flex-wrap items-center gap-1">
                {(['All', 'Specials', 'Breakfast', 'Break', 'Lunch', 'Supper'] as const).map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setSlotFilter(slot)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md ${
                      slotFilter === slot ? 'bg-[#faf8f3] text-[#047857] border border-slate-200' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {slot}
                  </button>
                ))}
              </div>
              <p className="text-xs text-slate-500">
                Configure daily meal pricing, portions in kitchen stock, availability, and Today&apos;s Daily Specials.
              </p>
            </div>
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-[#faf8f3] text-xs font-semibold text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Meal / Snack</th>
                  <th className="py-3 px-4">Slot &amp; Category</th>
                  <th className="py-3 px-4">Dietary / Special</th>
                  <th className="py-3 px-4 text-right">Unit Price</th>
                  <th className="py-3 px-4 text-right">Stock Qty</th>
                  <th className="py-3 px-4">Status</th>
                  {(canEdit || canDelete) && <th className="py-3 px-4 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-sm text-slate-500">
                      No canteen menu items configured yet. Click &quot;Add Daily Meal&quot; or &quot;Add Daily Specials&quot; above.
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((item) => (
                    <tr key={item.id} className="hover:bg-[#faf8f3]/70">
                      <td className="py-3 px-4 font-mono text-xs font-bold text-slate-700">{item.item_code}</td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">{item.name}</p>
                        {Boolean(item.is_special) && (
                          <p className="text-xs font-semibold text-amber-700">
                            Daily Special{item.special_note ? ` · ${item.special_note}` : ''}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        {item.meal_slot} · {item.category}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500">{item.dietary_tag || 'Standard'}</td>
                      <td className="py-3 px-4 text-right font-semibold text-slate-900 tabular-nums">
                        GH₵ {Number(item.unit_price || 0).toFixed(2)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-semibold tabular-nums ${
                          item.available_qty <= 10 ? 'text-amber-700' : 'text-slate-700'
                        }`}
                      >
                        {item.available_qty}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 text-xs font-semibold rounded-md border ${
                            item.status === 'Available' && item.available_qty > 0
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : item.status === 'Paused'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {item.status}
                        </span>
                      </td>
                      {(canEdit || canDelete) && (
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => handleToggleSpecial(item)}
                                className={`p-1.5 rounded-md ${
                                  item.is_special
                                    ? 'text-amber-600 bg-amber-50 hover:bg-amber-100'
                                    : 'text-slate-400 hover:text-amber-600 hover:bg-amber-50'
                                }`}
                                title={item.is_special ? 'Remove Daily Special flag' : 'Mark as Daily Special'}
                              >
                                <Star className="w-4 h-4" />
                              </button>
                            )}
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => handleQuickRestock(item, 10)}
                                className="px-2 py-1 text-xs font-semibold bg-[#faf8f3] border border-slate-300 hover:bg-emerald-50 hover:text-[#047857] rounded-md"
                                title="Restock +10 portions"
                              >
                                +10 Stock
                              </button>
                            )}
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => openEditItem(item)}
                                title="Edit menu item"
                                className="p-1.5 text-slate-600 hover:text-[#047857] hover:bg-emerald-50 rounded-md"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => handleDeleteItem(item)}
                                title="Delete menu item"
                                className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-md"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          /* TAB 3: TRANSACTION, PRE-ORDER & INVENTORY DEDUCTION LOG */
          <div className="overflow-x-auto">
            <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-white">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex flex-wrap items-center gap-1">
                  {(['All', 'Pending', 'Prepared', 'Picked Up'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => {
                        setLogStatusFilter(st);
                        setSalesPage(1);
                      }}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md ${
                        logStatusFilter === st
                          ? 'bg-[#faf8f3] text-[#047857] border border-slate-200'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-1 border-l border-slate-200 pl-3">
                  {(['All', 'Pre-order', 'Counter POS'] as const).map((ot) => (
                    <button
                      key={ot}
                      type="button"
                      onClick={() => {
                        setLogTypeFilter(ot);
                        setSalesPage(1);
                      }}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md ${
                        logTypeFilter === ot
                          ? 'bg-[#faf8f3] text-[#047857] border border-slate-200'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {ot === 'All' ? 'All Types' : ot}
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-xs text-slate-500">
                Audited ledger recording pre-order pickup windows, counter sales, and stock deductions.
              </p>
            </div>
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-[#faf8f3] text-xs font-semibold text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Order &amp; Date</th>
                  <th className="py-3 px-4">Meal Item</th>
                  <th className="py-3 px-4">Pickup Window / Ticket</th>
                  <th className="py-3 px-4">Buyer / Student</th>
                  <th className="py-3 px-4 text-right">Qty</th>
                  <th className="py-3 px-4 text-right">Total (GH₵)</th>
                  <th className="py-3 px-4">Inventory Deduction</th>
                  <th className="py-3 px-4">Payment &amp; Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSales.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-sm text-slate-500">
                      No canteen transactions recorded yet. Place a pre-order or counter sale to view logs.
                    </td>
                  </tr>
                ) : (
                  filteredSales.map((s) => {
                    const statusMeta = getCanteenStatusMeta(s.order_status);
                    return (
                    <tr key={s.id} className="hover:bg-[#faf8f3]/70">
                      <td className="py-3 px-4 text-xs tabular-nums">
                        <p className="font-mono font-bold text-slate-900">#{s.id}</p>
                        <p className="text-slate-500">
                          {s.sold_at
                            ? new Date(s.sold_at.replace(' ', 'T') + (s.sold_at.includes('Z') ? '' : 'Z')).toLocaleString(
                                'en-GB',
                                { dateStyle: 'short', timeStyle: 'short' }
                              )
                            : 'Today'}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">{s.item_name}</p>
                        <p className="text-xs text-slate-500 tabular-nums">
                          @ GH₵ {Number(s.unit_price || 0).toFixed(2)}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs">
                        {s.order_type === 'Pre-order' || s.pickup_time ? (
                          <div>
                            <p className="font-semibold text-[#047857]">
                              Pre-order {s.pickup_code ? `· ${s.pickup_code}` : ''}
                            </p>
                            <p className="text-slate-600">{s.pickup_time || 'Scheduled Pickup'}</p>
                            {s.pickup_notes && <p className="text-slate-500 italic">{s.pickup_notes}</p>}
                          </div>
                        ) : (
                          <span className="text-slate-500">Counter POS · Immediate</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        <p className="font-medium">{s.buyer_label || s.student_name || 'Walk-in'}</p>
                        {s.student_code && <p className="text-xs text-slate-500 font-mono">{s.student_code}</p>}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold tabular-nums">{s.quantity}</td>
                      <td className="py-3 px-4 text-right font-bold text-[#047857] tabular-nums">
                        GH₵ {Number(s.total_amount || 0).toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 tabular-nums">
                        {s.inventory_note || `−${s.quantity} portion(s) deducted`}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <p className="font-medium text-slate-800">{s.payment_method}</p>
                        <span
                          className={`inline-flex items-center gap-1 mt-0.5 px-2 py-0.5 text-[11px] font-semibold rounded-md border ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.key === 'Picked Up' ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : statusMeta.key === 'Prepared' ? (
                            <ShoppingBag className="w-3 h-3" />
                          ) : (
                            <Clock className="w-3 h-3" />
                          )}
                          {statusMeta.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {!isStudentOrParent && canEdit && statusMeta.key === 'Pending' && (
                            <button
                              type="button"
                              onClick={() => handleUpdateOrderStatus(s, 'Prepared')}
                              className="px-2 py-1 text-xs font-semibold bg-[#faf8f3] border border-slate-300 hover:bg-emerald-50 hover:text-[#047857] rounded-md"
                            >
                              Mark Prepared
                            </button>
                          )}
                          {!isStudentOrParent && canEdit && statusMeta.key === 'Prepared' && (
                            <button
                              type="button"
                              onClick={() => handleUpdateOrderStatus(s, 'Picked Up')}
                              className="px-2 py-1 text-xs font-semibold bg-[#047857] text-white hover:bg-[#065f46] rounded-md"
                            >
                              Mark Picked Up
                            </button>
                          )}
                          {((!isStudentOrParent && canDelete) ||
                            (isStudentOrParent && statusMeta.key === 'Pending')) && (
                            <button
                              type="button"
                              onClick={() => handleVoidSale(s)}
                              title={
                                isStudentOrParent
                                  ? 'Cancel pre-order and restore stock'
                                  : 'Void transaction and restore stock'
                              }
                              className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-md"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
            <TablePagination
              page={salesPage}
              limit={salesLimit}
              total={salesTotal}
              totalPages={salesTotalPages}
              onPageChange={setSalesPage}
              onLimitChange={(nextLimit) => {
                setSalesLimit(nextLimit);
                setSalesPage(1);
              }}
              noun="transactions"
            />
          </div>
        )}
      </div>

      {/* Add / Edit Menu Item & Daily Specials Modal */}
      <Modal
        open={itemModalOpen}
        onClose={() => setItemModalOpen(false)}
        title={
          editingItem
            ? `Edit Menu Item — ${editingItem.name}`
            : itemForm.is_special
            ? 'Add Daily Special Meal'
            : 'Add Daily Canteen Meal'
        }
        subtitle="Configure pricing, meal slot, daily portion stock, dietary tags, and Today's Daily Special highlight."
      >
        <form onSubmit={handleSaveItem} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Item Code</label>
              <input
                value={itemForm.item_code}
                onChange={(e) => setItemForm((p) => ({ ...p, item_code: e.target.value }))}
                placeholder="e.g. CAN-05"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Meal / Item Name *</label>
              <input
                required
                value={itemForm.name}
                onChange={(e) => setItemForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="e.g. Jollof Rice & Grilled Chicken"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
              <select
                value={itemForm.category}
                onChange={(e) => setItemForm((p) => ({ ...p, category: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Hot Meal">Hot Meal</option>
                <option value="Breakfast">Breakfast</option>
                <option value="Snack & Drink">Snack &amp; Drink</option>
                <option value="Beverage & Fruit">Beverage &amp; Fruit</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Meal Slot</label>
              <select
                value={itemForm.meal_slot}
                onChange={(e) => setItemForm((p) => ({ ...p, meal_slot: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Breakfast">Breakfast</option>
                <option value="Break">Morning Break</option>
                <option value="Lunch">Lunch</option>
                <option value="Supper">Supper (Boarding)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Unit Price (GH₵) *</label>
              <input
                type="number"
                step="0.5"
                min="0"
                required
                value={itemForm.unit_price}
                onChange={(e) => setItemForm((p) => ({ ...p, unit_price: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Daily Portion Stock *</label>
              <input
                type="number"
                min="0"
                required
                value={itemForm.available_qty}
                onChange={(e) => setItemForm((p) => ({ ...p, available_qty: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Dietary / Allergen Tag</label>
              <input
                value={itemForm.dietary_tag}
                onChange={(e) => setItemForm((p) => ({ ...p, dietary_tag: e.target.value }))}
                placeholder="e.g. Nut-Free, Vegetarian Option"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Availability Status</label>
              <select
                value={itemForm.status}
                onChange={(e) => setItemForm((p) => ({ ...p, status: e.target.value as CanteenItem['status'] }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Available">Available</option>
                <option value="Paused">Paused</option>
                <option value="Sold Out">Sold Out</option>
              </select>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-[#faf8f3] border border-slate-200 space-y-2">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={itemForm.is_special}
                onChange={(e) => setItemForm((p) => ({ ...p, is_special: e.target.checked }))}
                className="rounded border-slate-300 text-[#047857] focus:ring-[#047857]"
              />
              <span>Feature in Today&apos;s Daily Specials Spotlight</span>
            </label>
            {itemForm.is_special && (
              <input
                value={itemForm.special_note}
                onChange={(e) => setItemForm((p) => ({ ...p, special_note: e.target.value }))}
                placeholder="Special highlight note (e.g. Includes fresh chilled sobolo)"
                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
              />
            )}
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setItemModalOpen(false)} className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-semibold bg-[#047857] hover:bg-[#065f46] text-white rounded-lg disabled:opacity-60">
              {saving ? 'Saving...' : editingItem ? 'Save Menu Item' : itemForm.is_special ? 'Add Daily Special' : 'Add Daily Meal'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

/* ============================================================================
 * 2. VISITOR PASS & SECURITY GATE LOG VIEW
 * ============================================================================ */
export function VisitorSecurityView({
  canCreate,
  canEdit,
  canDelete,
}: {
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
}) {
  const [passes, setPasses] = useState<VisitorPass[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Checked In' | 'Escorted' | 'Checked Out'>('All');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [summary, setSummary] = useState({ totalCount: 0, insideCount: 0, escortedCount: 0, checkedOutCount: 0 });
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPass, setEditingPass] = useState<VisitorPass | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [form, setForm] = useState({
    visitor_name: '',
    phone: '',
    id_number: '',
    purpose: '',
    host_name: '',
    vehicle_plate: '',
    badge_number: '',
    status: 'Checked In' as VisitorPass['status'],
    security_officer: '',
    notes: '',
  });

  const loadPasses = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getVisitorPassesPaginated({ q: search, status: statusFilter, page, limit });
      setPasses(res.items || []);
      setTotal(res.total || 0);
      setTotalPages(res.totalPages || 1);
      if (res.summary) {
        setSummary({
          totalCount: Number(res.summary.totalCount || 0),
          insideCount: Number(res.summary.insideCount || 0),
          escortedCount: Number(res.summary.escortedCount || 0),
          checkedOutCount: Number(res.summary.checkedOutCount || 0),
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load security gate log');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, page, limit]);

  useEffect(() => {
    const t = setTimeout(() => {
      loadPasses();
    }, 150);
    return () => clearTimeout(t);
  }, [loadPasses]);

  const insideCount = summary.insideCount;
  const escortedCount = summary.escortedCount;
  const checkedOutCount = summary.checkedOutCount;
  const filtered = passes;

  const openAdd = () => {
    setEditingPass(null);
    setForm({
      visitor_name: '',
      phone: '',
      id_number: '',
      purpose: 'Parent Consultation',
      host_name: '',
      vehicle_plate: '',
      badge_number: `V-${String(passes.length + 101)}`,
      status: 'Checked In',
      security_officer: '',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEdit = (pass: VisitorPass) => {
    setEditingPass(pass);
    setForm({
      visitor_name: pass.visitor_name,
      phone: pass.phone || '',
      id_number: pass.id_number || '',
      purpose: pass.purpose || '',
      host_name: pass.host_name || '',
      vehicle_plate: pass.vehicle_plate || '',
      badge_number: pass.badge_number || '',
      status: pass.status,
      security_officer: pass.security_officer || '',
      notes: pass.notes || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (editingPass) {
        await api.updateVisitorPass(editingPass.id, form);
        setNotice(`Updated visitor pass ${editingPass.pass_code}.`);
      } else {
        await api.createVisitorPass(form);
        setNotice(`Issued security gate pass for ${form.visitor_name}.`);
      }
      setModalOpen(false);
      await loadPasses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save visitor pass');
    } finally {
      setSaving(false);
    }
  };

  const handleCheckout = async (pass: VisitorPass) => {
    try {
      await api.checkoutVisitorPass(pass.id);
      setNotice(`${pass.visitor_name} (${pass.pass_code}) signed out at gate.`);
      await loadPasses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to check out visitor');
    }
  };

  const handleDelete = async (pass: VisitorPass) => {
    try {
      await api.deleteVisitorPass(pass.id);
      setNotice(`Removed visitor log ${pass.pass_code}.`);
      await loadPasses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete visitor log');
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="text-xs font-semibold underline">Dismiss</button>
        </div>
      )}
      {notice && (
        <div className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-xs font-semibold underline">Dismiss</button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-medium">
            <Shield className="w-4 h-4 stroke-[1.75] text-slate-700" />
            On Campus Now
          </div>
          <p className="mt-1.5 text-2xl font-bold text-[#047857] tabular-nums">{insideCount}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-medium">
            <Users className="w-4 h-4 stroke-[1.75] text-slate-700" />
            Escorted Visits
          </div>
          <p className="mt-1.5 text-2xl font-bold text-amber-700 tabular-nums">{escortedCount}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-medium">
            <CheckCircle2 className="w-4 h-4 stroke-[1.75] text-slate-700" />
            Signed Out
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">{checkedOutCount}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-medium">
            <ClipboardCheck className="w-4 h-4 stroke-[1.75] text-slate-700" />
            Total Gate Logs
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">{summary.totalCount}</p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-[#faf8f3] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg">
            {(['All', 'Checked In', 'Escorted', 'Checked Out'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => {
                  setStatusFilter(st);
                  setPage(1);
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === st ? 'bg-[#047857] text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search visitor, pass code, host..."
                className="pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
              />
            </div>
            {canCreate && (
              <button
                type="button"
                onClick={openAdd}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#047857] hover:bg-[#065f46] text-white rounded-lg whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" /> Issue Gate Pass
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading security gate register...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-[#faf8f3] text-xs font-semibold text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Pass / Badge</th>
                  <th className="py-3 px-4">Visitor &amp; Contact</th>
                  <th className="py-3 px-4">Purpose &amp; Host</th>
                  <th className="py-3 px-4">Gate Officer / Plate</th>
                  <th className="py-3 px-4">Time In / Out</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-sm text-slate-500">
                      No visitor gate passes match the current filter.
                    </td>
                  </tr>
                ) : (
                  filtered.map((pass) => (
                    <tr key={pass.id} className="hover:bg-[#faf8f3]/70">
                      <td className="py-3 px-4">
                        <p className="font-mono text-xs font-bold text-slate-900">{pass.pass_code}</p>
                        {pass.badge_number && (
                          <p className="text-[11px] text-slate-500">Badge #{pass.badge_number}</p>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">{pass.visitor_name}</p>
                        <p className="text-xs text-slate-500">
                          {[pass.phone, pass.id_number ? `ID: ${pass.id_number}` : ''].filter(Boolean).join(' · ') || 'No contact'}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="text-slate-800 font-medium">{pass.purpose}</p>
                        <p className="text-xs text-slate-500">Host: {pass.host_name || 'Main Office'}</p>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        <p>{pass.security_officer || 'Gate Desk'}</p>
                        {pass.vehicle_plate && <p className="font-mono text-slate-500">Car: {pass.vehicle_plate}</p>}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 tabular-nums">
                        <p>In: {pass.check_in_at ? new Date(pass.check_in_at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }) : '—'}</p>
                        {pass.check_out_at && (
                          <p className="text-slate-500">
                            Out: {new Date(pass.check_out_at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 text-xs font-semibold rounded-md border ${
                            pass.status === 'Checked In'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : pass.status === 'Escorted'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          {pass.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {pass.status !== 'Checked Out' && canEdit && (
                            <button
                              type="button"
                              onClick={() => handleCheckout(pass)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-[#faf8f3] border border-slate-300 hover:bg-emerald-50 hover:text-[#047857] rounded-md"
                            >
                              <LogOut className="w-3.5 h-3.5" /> Check Out
                            </button>
                          )}
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openEdit(pass)}
                              title="Edit pass"
                              className="p-1.5 text-slate-600 hover:text-[#047857] hover:bg-emerald-50 rounded-md"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDelete(pass)}
                              title="Delete log"
                              className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-md"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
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
          noun="visitor passes"
        />
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingPass ? `Edit Visitor Pass — ${editingPass.pass_code}` : 'Issue Visitor Gate Pass'}
        subtitle="Record security verification, host teacher/office, badge assignment, and vehicle plate."
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Visitor Full Name *</label>
              <input
                required
                value={form.visitor_name}
                onChange={(e) => setForm((p) => ({ ...p, visitor_name: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Phone Number</label>
              <input
                value={form.phone}
                onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                placeholder="e.g. 0501102988"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Ghana Card / ID Number</label>
              <input
                value={form.id_number}
                onChange={(e) => setForm((p) => ({ ...p, id_number: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Badge Number</label>
              <input
                value={form.badge_number}
                onChange={(e) => setForm((p) => ({ ...p, badge_number: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Purpose of Visit *</label>
              <input
                required
                value={form.purpose}
                onChange={(e) => setForm((p) => ({ ...p, purpose: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Person / Office Visiting</label>
              <input
                value={form.host_name}
                onChange={(e) => setForm((p) => ({ ...p, host_name: e.target.value }))}
                placeholder="e.g. Headmaster's Office"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Vehicle Plate (If Driving)</label>
              <input
                value={form.vehicle_plate}
                onChange={(e) => setForm((p) => ({ ...p, vehicle_plate: e.target.value }))}
                placeholder="e.g. GR-4122-24"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Gate Security Officer</label>
              <input
                value={form.security_officer}
                onChange={(e) => setForm((p) => ({ ...p, security_officer: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          {editingPass && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Gate Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm((p) => ({ ...p, status: e.target.value as VisitorPass['status'] }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Checked In">Checked In</option>
                <option value="Escorted">Escorted</option>
                <option value="Checked Out">Checked Out</option>
              </select>
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Security Notes</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-semibold bg-[#047857] hover:bg-[#065f46] text-white rounded-lg disabled:opacity-60">
              {saving ? 'Saving...' : editingPass ? 'Save Changes' : 'Issue Gate Pass'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

/* ============================================================================
 * 3. CLUBS & SOCIETIES VIEW
 * ============================================================================ */
export function ClubsSocietiesView({
  isStudentOrParent,
  canCreate,
  canEdit,
  canDelete,
}: {
  isStudentOrParent: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
}) {
  const [clubs, setClubs] = useState<SchoolClub[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [clubModalOpen, setClubModalOpen] = useState(false);
  const [editingClub, setEditingClub] = useState<SchoolClub | null>(null);
  const [clubForm, setClubForm] = useState({
    name: '',
    category: 'Academic & STEM',
    patron_teacher_id: '',
    patron_name: '',
    meeting_day: 'Wednesdays',
    meeting_time: '2:00 PM',
    venue: '',
    max_members: '40',
    description: '',
  });
  const [saving, setSaving] = useState(false);

  const [membersClub, setMembersClub] = useState<SchoolClub | null>(null);
  const [members, setMembers] = useState<ClubMembership[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [newMemberStudentId, setNewMemberStudentId] = useState('');
  const [newMemberRole, setNewMemberRole] = useState('Member');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [clubList, teacherList, studentList] = await Promise.all([
        api.getClubs(),
        isStudentOrParent ? Promise.resolve([] as Teacher[]) : api.getTeachers().catch(() => []),
        isStudentOrParent ? Promise.resolve([] as Student[]) : api.getStudents().catch(() => []),
      ]);
      setClubs(clubList);
      setTeachers(teacherList);
      setStudents(studentList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load clubs & societies');
    } finally {
      setLoading(false);
    }
  }, [isStudentOrParent]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return clubs;
    return clubs.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        (c.patron_name || '').toLowerCase().includes(q) ||
        (c.venue || '').toLowerCase().includes(q)
    );
  }, [clubs, search]);

  const totalMembers = clubs.reduce((sum, c) => sum + Number(c.member_count || 0), 0);

  const openAddClub = () => {
    setEditingClub(null);
    setClubForm({
      name: '',
      category: 'Academic & STEM',
      patron_teacher_id: '',
      patron_name: '',
      meeting_day: 'Wednesdays',
      meeting_time: '2:00 PM',
      venue: '',
      max_members: '40',
      description: '',
    });
    setClubModalOpen(true);
  };

  const openEditClub = (club: SchoolClub) => {
    setEditingClub(club);
    setClubForm({
      name: club.name,
      category: club.category || 'Academic & STEM',
      patron_teacher_id: club.patron_teacher_id ? String(club.patron_teacher_id) : '',
      patron_name: club.patron_name || '',
      meeting_day: club.meeting_day || 'Wednesdays',
      meeting_time: club.meeting_time || '2:00 PM',
      venue: club.venue || '',
      max_members: String(club.max_members || 40),
      description: club.description || '',
    });
    setClubModalOpen(true);
  };

  const handleSaveClub = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const selectedTeacher = teachers.find((t) => String(t.id) === clubForm.patron_teacher_id);
      const payload = {
        name: clubForm.name.trim(),
        category: clubForm.category,
        patron_teacher_id: selectedTeacher ? selectedTeacher.id : null,
        patron_name: selectedTeacher ? `${selectedTeacher.first_name} ${selectedTeacher.last_name}` : clubForm.patron_name.trim(),
        meeting_day: clubForm.meeting_day,
        meeting_time: clubForm.meeting_time,
        venue: clubForm.venue.trim(),
        max_members: Math.max(5, Number(clubForm.max_members || 40)),
        description: clubForm.description.trim(),
      };
      if (editingClub) {
        await api.updateClub(editingClub.id, payload);
        setNotice(`Updated club "${payload.name}".`);
      } else {
        await api.createClub(payload);
        setNotice(`Created club "${payload.name}".`);
      }
      setClubModalOpen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save club');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteClub = async (club: SchoolClub) => {
    try {
      await api.deleteClub(club.id);
      setNotice(`Removed club "${club.name}".`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete club');
    }
  };

  const openMembers = async (club: SchoolClub) => {
    setMembersClub(club);
    setMembersLoading(true);
    setNewMemberStudentId('');
    setNewMemberRole('Member');
    try {
      const list = await api.getClubMembers(club.id);
      setMembers(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load club members');
    } finally {
      setMembersLoading(false);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!membersClub || !newMemberStudentId) return;
    try {
      await api.addClubMember(membersClub.id, {
        student_id: Number(newMemberStudentId),
        role_in_club: newMemberRole,
      });
      setNewMemberStudentId('');
      const [list] = await Promise.all([api.getClubMembers(membersClub.id), loadData()]);
      setMembers(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add member');
    }
  };

  const handleRemoveMember = async (memberId: number) => {
    if (!membersClub) return;
    try {
      await api.removeClubMember(membersClub.id, memberId);
      const [list] = await Promise.all([api.getClubMembers(membersClub.id), loadData()]);
      setMembers(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove member');
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="text-xs font-semibold underline">Dismiss</button>
        </div>
      )}
      {notice && (
        <div className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-xs font-semibold underline">Dismiss</button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-medium">
            <Trophy className="w-4 h-4 stroke-[1.75] text-slate-700" />
            Active Clubs &amp; Societies
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">{clubs.length}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-medium">
            <Users className="w-4 h-4 stroke-[1.75] text-slate-700" />
            Student Memberships
          </div>
          <p className="mt-1.5 text-2xl font-bold text-[#047857] tabular-nums">{totalMembers}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-medium">
            <Sparkles className="w-4 h-4 stroke-[1.75] text-slate-700" />
            Assigned Teacher Patrons
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
            {clubs.filter((c) => Boolean(c.patron_name)).length}
          </p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-[#faf8f3] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Co-Curricular Clubs &amp; Student Societies</h3>
            <p className="text-xs text-slate-500">Manage faculty patrons, weekly meeting venues, and student club rosters.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search club, patron, venue..."
                className="pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
              />
            </div>
            {!isStudentOrParent && canCreate && (
              <button
                type="button"
                onClick={openAddClub}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#047857] hover:bg-[#065f46] text-white rounded-lg whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" /> Create Club
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading clubs &amp; societies...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-[#faf8f3] text-xs font-semibold text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Club Name</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Teacher Patron</th>
                  <th className="py-3 px-4">Schedule &amp; Venue</th>
                  <th className="py-3 px-4 text-right">Members</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                      No clubs or societies registered yet.
                    </td>
                  </tr>
                ) : (
                  filtered.map((club) => (
                    <tr key={club.id} className="hover:bg-[#faf8f3]/70">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">{club.name}</p>
                        {club.description && <p className="text-xs text-slate-500 line-clamp-1">{club.description}</p>}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">{club.category}</td>
                      <td className="py-3 px-4 text-slate-700">{club.patron_name || 'Unassigned'}</td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        <p>{club.meeting_day} · {club.meeting_time}</p>
                        <p className="text-slate-500">{club.venue || 'Main Hall'}</p>
                      </td>
                      <td className="py-3 px-4 text-right font-semibold tabular-nums text-slate-900">
                        {club.member_count || 0} / {club.max_members}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openMembers(club)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-[#faf8f3] border border-slate-300 hover:bg-emerald-50 hover:text-[#047857] rounded-md"
                          >
                            <Users className="w-3.5 h-3.5" /> Members
                          </button>
                          {!isStudentOrParent && canEdit && (
                            <button
                              type="button"
                              onClick={() => openEditClub(club)}
                              title="Edit club"
                              className="p-1.5 text-slate-600 hover:text-[#047857] hover:bg-emerald-50 rounded-md"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          )}
                          {!isStudentOrParent && canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDeleteClub(club)}
                              title="Delete club"
                              className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-md"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={clubModalOpen}
        onClose={() => setClubModalOpen(false)}
        title={editingClub ? `Edit Club — ${editingClub.name}` : 'Create School Club or Society'}
        subtitle="Assign a faculty patron, meeting day, venue, and maximum capacity."
      >
        <form onSubmit={handleSaveClub} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Club Name *</label>
              <input
                required
                value={clubForm.name}
                onChange={(e) => setClubForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="e.g. Robotics & STEM Club"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
              <select
                value={clubForm.category}
                onChange={(e) => setClubForm((p) => ({ ...p, category: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Academic & STEM">Academic &amp; STEM</option>
                <option value="Arts & Culture">Arts &amp; Culture</option>
                <option value="Sports & Athletics">Sports &amp; Athletics</option>
                <option value="Civic & Leadership">Civic &amp; Leadership</option>
                <option value="Faith & Community">Faith &amp; Community</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Teacher Patron</label>
              <select
                value={clubForm.patron_teacher_id}
                onChange={(e) => {
                  const t = teachers.find((x) => String(x.id) === e.target.value);
                  setClubForm((p) => ({
                    ...p,
                    patron_teacher_id: e.target.value,
                    patron_name: t ? `${t.first_name} ${t.last_name}` : p.patron_name,
                  }));
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select Teacher Patron...</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.first_name} {t.last_name} ({t.department || t.designation || t.staff_type})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Max Capacity</label>
              <input
                type="number"
                min="5"
                value={clubForm.max_members}
                onChange={(e) => setClubForm((p) => ({ ...p, max_members: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Meeting Day</label>
              <input
                value={clubForm.meeting_day}
                onChange={(e) => setClubForm((p) => ({ ...p, meeting_day: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Meeting Time</label>
              <input
                value={clubForm.meeting_time}
                onChange={(e) => setClubForm((p) => ({ ...p, meeting_time: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Campus Venue</label>
            <input
              value={clubForm.venue}
              onChange={(e) => setClubForm((p) => ({ ...p, venue: e.target.value }))}
              placeholder="e.g. Science Lab 1"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Club Charter / Description</label>
            <textarea
              rows={2}
              value={clubForm.description}
              onChange={(e) => setClubForm((p) => ({ ...p, description: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setClubModalOpen(false)} className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-semibold bg-[#047857] hover:bg-[#065f46] text-white rounded-lg disabled:opacity-60">
              {saving ? 'Saving...' : editingClub ? 'Save Club Changes' : 'Create Club'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(membersClub)}
        onClose={() => setMembersClub(null)}
        title={membersClub ? `${membersClub.name} — Roster` : 'Club Roster'}
        subtitle="View enrolled students and assign club leadership roles."
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4">
          {!isStudentOrParent && (canCreate || canEdit) && (
            <form onSubmit={handleAddMember} className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200 flex flex-wrap items-end gap-2">
              <div className="flex-1 min-w-[200px]">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Add Student</label>
                <select
                  required
                  value={newMemberStudentId}
                  onChange={(e) => setNewMemberStudentId(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Select active student...</option>
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.student_code} — {s.first_name} {s.last_name} ({s.grade_level})
                    </option>
                  ))}
                </select>
              </div>
              <div className="w-36">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Role</label>
                <select
                  value={newMemberRole}
                  onChange={(e) => setNewMemberRole(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Member">Member</option>
                  <option value="President">President</option>
                  <option value="Vice President">Vice President</option>
                  <option value="Secretary">Secretary</option>
                  <option value="Treasurer">Treasurer</option>
                  <option value="Team Captain">Team Captain</option>
                </select>
              </div>
              <button type="submit" className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-[#047857] hover:bg-[#065f46] text-white rounded-lg">
                <UserPlus className="w-3.5 h-3.5" /> Enroll
              </button>
            </form>
          )}

          {membersLoading ? (
            <p className="text-sm text-slate-500 py-4 text-center">Loading club members...</p>
          ) : members.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">No student members enrolled in this club yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {members.map((m) => (
                <div key={m.id} className="px-4 py-2.5 flex items-center justify-between gap-3 bg-white">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar
                      photoUrl={m.photo_url}
                      name={`${m.first_name || ''} ${m.last_name || ''}`.trim() || 'Student'}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {m.first_name} {m.last_name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {m.student_code} · {m.grade_level} {m.section} · <span className="font-semibold text-[#047857]">{m.role_in_club}</span>
                      </p>
                    </div>
                  </div>
                  {!isStudentOrParent && (canEdit || canDelete) && (
                    <button
                      type="button"
                      onClick={() => handleRemoveMember(m.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md"
                      title="Remove from club"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}

/* ============================================================================
 * 4. GRADUATION & OFFICIAL CERTIFICATE PRINTING VIEW
 * ============================================================================ */
async function generateCertificatePdf(cert: GraduationCertificateItem, school: School) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const w = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();

  // Warm parchment background + classic double gold/emerald certificate border
  doc.setFillColor(250, 248, 243);
  doc.rect(0, 0, w, h, 'F');

  doc.setDrawColor(4, 120, 87);
  doc.setLineWidth(4);
  doc.rect(24, 24, w - 48, h - 48);

  doc.setDrawColor(180, 130, 20);
  doc.setLineWidth(1.5);
  doc.rect(34, 34, w - 68, h - 68);

  // School crest top-left
  const crest = await resolveImageForPdf(school.crest_url || school.logo_url);
  if (crest) {
    try {
      doc.addImage(crest.dataUrl, crest.format, 58, 52, 64, 64);
    } catch {
      drawFallbackSchoolCrest(doc, 58, 52, 64, school.name.slice(0, 2));
    }
  } else {
    drawFallbackSchoolCrest(doc, 58, 52, 64, school.name.slice(0, 2));
  }

  // Student portrait top-right
  const studentPhoto = await resolveImageForPdf(cert.photo_url);
  if (studentPhoto) {
    try {
      doc.setDrawColor(180, 130, 20);
      doc.setLineWidth(1.5);
      doc.rect(w - 130, 50, 72, 82);
      doc.addImage(studentPhoto.dataUrl, studentPhoto.format, w - 128, 52, 68, 78);
    } catch {
      // Ignore invalid photo frame cleanly
    }
  }

  doc.setFont('times', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(4, 120, 87);
  doc.text(school.name.toUpperCase(), w / 2, 78, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text([school.district, school.address].filter(Boolean).join(' · ').toUpperCase(), w / 2, 96, { align: 'center' });

  doc.setFont('times', 'bold');
  doc.setFontSize(28);
  doc.setTextColor(15, 23, 42);
  doc.text(cert.award_title.toUpperCase(), w / 2, 154, { align: 'center' });

  doc.setFont('times', 'italic');
  doc.setFontSize(13);
  doc.setTextColor(100, 116, 139);
  doc.text('This is to officially certify that', w / 2, 190, { align: 'center' });

  doc.setFont('times', 'bold');
  doc.setFontSize(30);
  doc.setTextColor(4, 120, 87);
  doc.text(cert.student_name, w / 2, 232, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `Student ID: ${cert.student_code}   |   Class: ${cert.grade_level} ${cert.section}   |   Class of ${cert.graduation_year}`,
    w / 2,
    258,
    { align: 'center' }
  );

  doc.setFont('times', 'normal');
  doc.setFontSize(13);
  doc.setTextColor(30, 41, 59);
  const citation =
    cert.citation_text ||
    `has satisfactorily fulfilled all prescribed curriculum, conduct, and academic assessment requirements and is hereby awarded this distinction.`;
  const wrapped = doc.splitTextToSize(citation, w - 200);
  doc.text(wrapped, w / 2, 294, { align: 'center' });

  if (cert.honours_label) {
    doc.setFont('times', 'bolditalic');
    doc.setFontSize(15);
    doc.setTextColor(161, 98, 7);
    doc.text(
      `Distinction: ${cert.honours_label}${cert.cumulative_average ? ` (Cumulative Average: ${Number(cert.cumulative_average).toFixed(1)}%)` : ''}`,
      w / 2,
      348,
      { align: 'center' }
    );
  }

  // Verification QR bottom center
  try {
    const qrPayload = JSON.stringify({
      certNo: cert.certificate_no,
      studentCode: cert.student_code,
      hash: cert.verification_hash,
      school: school.name,
    });
    const qrDataUrl = await QRCode.toDataURL(qrPayload, { width: 120, margin: 1 });
    doc.addImage(qrDataUrl, 'PNG', w / 2 - 36, h - 134, 72, 72);
  } catch {
    // Skip QR cleanly if unavailable
  }

  // Signature block left (Issued date / Ref) & right (Head Teacher)
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Certificate No: ${cert.certificate_no}`, 64, h - 98);
  doc.text(`Date Issued: ${cert.issued_date}`, 64, h - 82);
  doc.text(`Verification Hash: ${cert.verification_hash}`, 64, h - 66);

  const sig = await resolveImageForPdf(school.head_teacher_signature_url);
  if (sig) {
    try {
      doc.addImage(sig.dataUrl, sig.format, w - 210, h - 134, 130, 40);
    } catch {
      // Ignore signature fallback
    }
  }
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(1);
  doc.line(w - 230, h - 90, w - 64, h - 90);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('Head Teacher / Principal', w - 147, h - 75, { align: 'center' });

  doc.save(`${cert.certificate_no}-${cert.student_code}.pdf`);
}

export function GraduationCertificatesView({
  isStudentOrParent,
  canCreate,
  canEdit,
  canDelete,
  school,
}: {
  isStudentOrParent: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  school: School;
}) {
  const [tab, setTab] = useState<'issued' | 'candidates'>(isStudentOrParent ? 'issued' : 'candidates');
  const [candidates, setCandidates] = useState<GraduationCandidateItem[]>([]);
  const [certificates, setCertificates] = useState<GraduationCertificateItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCert, setEditingCert] = useState<GraduationCertificateItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [printingId, setPrintingId] = useState<number | null>(null);

  const [form, setForm] = useState({
    student_id: '',
    template_key: 'diploma' as GraduationTemplateKey,
    award_title: 'Certificate of Graduation & Completion',
    honours_label: 'Distinction',
    graduation_year: new Date().getFullYear().toString(),
    issued_date: new Date().toISOString().slice(0, 10),
    citation_text:
      'Having satisfied the prescribed curriculum and character requirements of the institution, this certificate is duly conferred.',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [candList, certList] = await Promise.all([
        isStudentOrParent ? Promise.resolve([] as GraduationCandidateItem[]) : api.getGraduationCandidates().catch(() => []),
        api.getGraduationCertificates(),
      ]);
      setCandidates(candList);
      setCertificates(certList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load graduation records');
    } finally {
      setLoading(false);
    }
  }, [isStudentOrParent]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredCandidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return candidates;
    return candidates.filter(
      (c) =>
        `${c.first_name} ${c.last_name}`.toLowerCase().includes(q) ||
        c.student_code.toLowerCase().includes(q) ||
        c.grade_level.toLowerCase().includes(q)
    );
  }, [candidates, search]);

  const filteredCerts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return certificates;
    return certificates.filter(
      (c) =>
        c.student_name.toLowerCase().includes(q) ||
        c.certificate_no.toLowerCase().includes(q) ||
        c.student_code.toLowerCase().includes(q) ||
        c.award_title.toLowerCase().includes(q)
    );
  }, [certificates, search]);

  const openIssueForStudent = (cand?: GraduationCandidateItem) => {
    setEditingCert(null);
    setForm({
      student_id: cand ? String(cand.student_id) : candidates[0] ? String(candidates[0].student_id) : '',
      template_key: cand && cand.cumulative_average >= 80 ? 'honours' : 'diploma',
      award_title: 'Certificate of Graduation & Completion',
      honours_label: cand?.suggested_honours || 'Merit',
      graduation_year: new Date().getFullYear().toString(),
      issued_date: new Date().toISOString().slice(0, 10),
      citation_text:
        'Having satisfied the prescribed curriculum and character requirements of the institution, this certificate is duly conferred.',
    });
    setModalOpen(true);
  };

  const openEditCert = (cert: GraduationCertificateItem) => {
    setEditingCert(cert);
    setForm({
      student_id: String(cert.student_id),
      template_key: cert.template_key,
      award_title: cert.award_title,
      honours_label: cert.honours_label || '',
      graduation_year: cert.graduation_year,
      issued_date: cert.issued_date,
      citation_text: cert.citation_text || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.student_id && !editingCert) return;
    setSaving(true);
    setError(null);
    try {
      if (editingCert) {
        await api.updateGraduationCertificate(editingCert.id, {
          template_key: form.template_key,
          award_title: form.award_title.trim(),
          honours_label: form.honours_label.trim(),
          graduation_year: form.graduation_year.trim(),
          issued_date: form.issued_date,
          citation_text: form.citation_text.trim(),
        });
        setNotice(`Certificate ${editingCert.certificate_no} updated.`);
      } else {
        await api.issueGraduationCertificate({
          student_id: Number(form.student_id),
          template_key: form.template_key,
          award_title: form.award_title.trim(),
          honours_label: form.honours_label.trim(),
          graduation_year: form.graduation_year.trim(),
          issued_date: form.issued_date,
          citation_text: form.citation_text.trim(),
        });
        setNotice('Official graduation certificate issued and ready to print.');
        setTab('issued');
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save certificate');
    } finally {
      setSaving(false);
    }
  };

  const handlePrint = async (cert: GraduationCertificateItem) => {
    setPrintingId(cert.id);
    try {
      await generateCertificatePdf(cert, school);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate certificate PDF');
    } finally {
      setPrintingId(null);
    }
  };

  const handleDelete = async (cert: GraduationCertificateItem) => {
    try {
      await api.deleteGraduationCertificate(cert.id);
      setNotice(`Removed certificate ${cert.certificate_no}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete certificate');
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="text-xs font-semibold underline">Dismiss</button>
        </div>
      )}
      {notice && (
        <div className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-xs font-semibold underline">Dismiss</button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-medium">
            <Users className="w-4 h-4 stroke-[1.75] text-slate-700" />
            Graduating Candidates
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">{candidates.length}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-medium">
            <Award className="w-4 h-4 stroke-[1.75] text-slate-700" />
            Issued Certificates
          </div>
          <p className="mt-1.5 text-2xl font-bold text-[#047857] tabular-nums">{certificates.length}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-medium">
            <Printer className="w-4 h-4 stroke-[1.75] text-slate-700" />
            QR-Verified PDF Printing
          </div>
          <p className="mt-1.5 text-sm font-semibold text-slate-900">Crest, Portrait &amp; Signature Ready</p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-[#faf8f3] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg">
            {!isStudentOrParent && (
              <button
                type="button"
                onClick={() => setTab('candidates')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  tab === 'candidates' ? 'bg-[#047857] text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Eligible Candidates ({candidates.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => setTab('issued')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === 'issued' ? 'bg-[#047857] text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Issued Certificates ({certificates.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search student, cert #..."
                className="pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
              />
            </div>
            {!isStudentOrParent && canCreate && (
              <button
                type="button"
                onClick={() => openIssueForStudent()}
                disabled={candidates.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#047857] hover:bg-[#065f46] text-white rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" /> Issue Certificate
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading graduation &amp; certificate data...</div>
        ) : tab === 'candidates' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-[#faf8f3] text-xs font-semibold text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Student</th>
                  <th className="py-3 px-4">Class &amp; Status</th>
                  <th className="py-3 px-4 text-right">Subjects Graded</th>
                  <th className="py-3 px-4 text-right">Avg / GPA</th>
                  <th className="py-3 px-4">Suggested Honours</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCandidates.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                      No graduation candidates found.
                    </td>
                  </tr>
                ) : (
                  filteredCandidates.map((cand) => (
                    <tr key={cand.student_id} className="hover:bg-[#faf8f3]/70">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <Avatar photoUrl={cand.photo_url} name={`${cand.first_name} ${cand.last_name}`} size="sm" />
                          <div>
                            <p className="font-semibold text-slate-900">{cand.first_name} {cand.last_name}</p>
                            <p className="text-xs text-slate-500">{cand.student_code}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">
                        {cand.grade_level} {cand.section} · {cand.status}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums">{cand.graded_subjects}</td>
                      <td className="py-3 px-4 text-right font-semibold tabular-nums text-slate-900">
                        {Number(cand.cumulative_average || 0).toFixed(1)}% · {Number(cand.cumulative_gpa || 0).toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold text-[#047857]">{cand.suggested_honours}</td>
                      <td className="py-3 px-4 text-right">
                        {canCreate && (
                          <button
                            type="button"
                            onClick={() => openIssueForStudent(cand)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-[#047857] hover:bg-[#065f46] text-white rounded-md"
                          >
                            <Award className="w-3.5 h-3.5" />
                            {cand.issued_certificates_count > 0 ? 'Issue Another' : 'Issue Certificate'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-[#faf8f3] text-xs font-semibold text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Certificate #</th>
                  <th className="py-3 px-4">Graduate</th>
                  <th className="py-3 px-4">Award &amp; Distinction</th>
                  <th className="py-3 px-4">Issued</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCerts.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-sm text-slate-500">
                      No graduation certificates issued yet.
                    </td>
                  </tr>
                ) : (
                  filteredCerts.map((cert) => (
                    <tr key={cert.id} className="hover:bg-[#faf8f3]/70">
                      <td className="py-3 px-4">
                        <p className="font-mono text-xs font-bold text-slate-900">{cert.certificate_no}</p>
                        <p className="font-mono text-[11px] text-slate-500">Hash: {cert.verification_hash}</p>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <Avatar photoUrl={cert.photo_url} name={cert.student_name} size="sm" />
                          <div>
                            <p className="font-semibold text-slate-900">{cert.student_name}</p>
                            <p className="text-xs text-slate-500">
                              {cert.student_code} · {cert.grade_level} {cert.section}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900">{cert.award_title}</p>
                        <p className="text-xs text-[#047857] font-semibold">
                          {cert.honours_label} · Class of {cert.graduation_year}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 tabular-nums">{cert.issued_date}</td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={printingId === cert.id}
                            onClick={() => handlePrint(cert)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-[#faf8f3] border border-slate-300 hover:bg-emerald-50 hover:text-[#047857] rounded-md"
                          >
                            <Printer className="w-3.5 h-3.5" /> {printingId === cert.id ? 'Generating...' : 'Print PDF'}
                          </button>
                          {!isStudentOrParent && canEdit && (
                            <button
                              type="button"
                              onClick={() => openEditCert(cert)}
                              title="Edit certificate"
                              className="p-1.5 text-slate-600 hover:text-[#047857] hover:bg-emerald-50 rounded-md"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          )}
                          {!isStudentOrParent && canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDelete(cert)}
                              title="Delete certificate"
                              className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-md"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingCert ? `Edit Certificate — ${editingCert.certificate_no}` : 'Issue Official Graduation Certificate'}
        subtitle="Creates a QR-verified diploma ready for landscape PDF printing."
      >
        <form onSubmit={handleSave} className="space-y-4">
          {!editingCert && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Select Graduating Student *</label>
              <select
                required
                value={form.student_id}
                onChange={(e) => setForm((p) => ({ ...p, student_id: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Choose candidate...</option>
                {candidates.map((c) => (
                  <option key={c.student_id} value={c.student_id}>
                    {c.student_code} — {c.first_name} {c.last_name} ({c.grade_level})
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Certificate Template</label>
              <select
                value={form.template_key}
                onChange={(e) => setForm((p) => ({ ...p, template_key: e.target.value as GraduationTemplateKey }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="diploma">Official Diploma</option>
                <option value="completion">Certificate of Completion</option>
                <option value="honours">Academic Honours Award</option>
                <option value="leadership">Leadership &amp; Service Award</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Honours / Distinction Label</label>
              <input
                value={form.honours_label}
                onChange={(e) => setForm((p) => ({ ...p, honours_label: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Graduation Year</label>
              <input
                value={form.graduation_year}
                onChange={(e) => setForm((p) => ({ ...p, graduation_year: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Issued Date</label>
              <input
                type="date"
                value={form.issued_date}
                onChange={(e) => setForm((p) => ({ ...p, issued_date: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Certificate Award Title *</label>
            <input
              required
              value={form.award_title}
              onChange={(e) => setForm((p) => ({ ...p, award_title: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Official Citation Text</label>
            <textarea
              rows={3}
              value={form.citation_text}
              onChange={(e) => setForm((p) => ({ ...p, citation_text: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-semibold bg-[#047857] hover:bg-[#065f46] text-white rounded-lg disabled:opacity-60">
              {saving ? 'Saving...' : editingCert ? 'Save Certificate' : 'Issue Certificate'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

/* ============================================================================
 * 5. PARENTS & GUARDIANS DIRECTORY VIEW
 * ============================================================================ */
export function ParentsDirectoryView({ canEdit }: { canEdit: boolean }) {
  const [parents, setParents] = useState<ParentDirectoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [summary, setSummary] = useState({ totalHouseholds: 0, totalWards: 0, totalUnpaid: 0 });
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [editingEntry, setEditingEntry] = useState<ParentDirectoryEntry | null>(null);
  const [form, setForm] = useState({ guardian_name: '', guardian_phone: '', email: '' });
  const [saving, setSaving] = useState(false);

  // Sibling & Parent Portal Linking Modal State
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [allStudents, setAllStudents] = useState<Student[]>([]);
  const [studentPickerQuery, setStudentPickerQuery] = useState('');
  const [selectedSiblingIds, setSelectedSiblingIds] = useState<number[]>([]);
  const [linkForm, setLinkForm] = useState({
    guardian_name: '',
    mother_name: '',
    guardian_phone: '',
    guardian_email: '',
    address: '',
    create_or_sync_portal_account: true,
    portal_password: '',
  });
  const [linking, setLinking] = useState(false);

  const loadParents = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getParentsDirectoryPaginated({ q: search, page, limit });
      setParents(res.items || []);
      setTotal(res.total || 0);
      setTotalPages(res.totalPages || 1);
      if (res.summary) {
        setSummary({
          totalHouseholds: Number(res.summary.totalHouseholds || 0),
          totalWards: Number(res.summary.totalWards || 0),
          totalUnpaid: Number(res.summary.totalUnpaid || 0),
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load parents directory');
    } finally {
      setLoading(false);
    }
  }, [search, page, limit]);

  useEffect(() => {
    const t = setTimeout(() => {
      loadParents();
    }, 150);
    return () => clearTimeout(t);
  }, [loadParents]);

  const filtered = parents;
  const totalWards = summary.totalWards;
  const totalUnpaid = summary.totalUnpaid;

  const openEdit = (entry: ParentDirectoryEntry) => {
    setEditingEntry(entry);
    setForm({
      guardian_name: entry.guardian_name,
      guardian_phone: entry.guardian_phone,
      email: entry.guardian_email,
    });
  };

  const openLinkSiblingsModal = async (entry?: ParentDirectoryEntry) => {
    setLinkModalOpen(true);
    setStudentPickerQuery('');
    setSelectedSiblingIds(entry ? entry.wards.map((w) => w.student_id) : []);
    setLinkForm({
      guardian_name: entry?.guardian_name || '',
      mother_name: entry?.mother_name || '',
      guardian_phone: entry?.guardian_phone || '',
      guardian_email: entry?.portal_email || entry?.guardian_email || '',
      address: entry?.address || '',
      create_or_sync_portal_account: true,
      portal_password: '',
    });
    if (allStudents.length === 0) {
      try {
        const list = await api.getStudents();
        setAllStudents(Array.isArray(list) ? list : []);
      } catch {
        // ignore picker load error
      }
    }
  };

  const handleLinkSiblings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedSiblingIds.length === 0) {
      setError('Select at least one student to link to this parent/guardian family.');
      return;
    }
    setLinking(true);
    setError(null);
    try {
      const res = await api.linkSiblings({
        student_ids: selectedSiblingIds,
        guardian_name: linkForm.guardian_name.trim() || undefined,
        mother_name: linkForm.mother_name.trim() || undefined,
        guardian_phone: linkForm.guardian_phone.trim() || undefined,
        guardian_email: linkForm.guardian_email.trim() || undefined,
        address: linkForm.address.trim() || undefined,
        create_or_sync_portal_account: linkForm.create_or_sync_portal_account,
        portal_password: linkForm.portal_password.trim() || undefined,
      });
      setNotice(
        `Linked ${res.linked_count} sibling(s) under ${res.guardian_name}${res.portal_email ? ` · Parent Portal synced (${res.portal_email})` : ''}.`
      );
      setLinkModalOpen(false);
      await loadParents();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to link siblings');
    } finally {
      setLinking(false);
    }
  };

  const handleUnlinkChild = async (studentId: number, studentName: string) => {
    setError(null);
    try {
      await api.unlinkSibling(studentId);
      setNotice(`Removed ${studentName} from family sibling group.`);
      await loadParents();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to unlink sibling');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEntry) return;
    setSaving(true);
    setError(null);
    try {
      await api.updateGuardianInfo({
        student_ids: editingEntry.wards.map((w) => w.student_id),
        guardian_name: form.guardian_name.trim(),
        guardian_phone: form.guardian_phone.trim(),
        email: form.email.trim(),
      });
      setNotice(`Updated guardian contact for ${form.guardian_name}.`);
      setEditingEntry(null);
      await loadParents();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update guardian info');
    } finally {
      setSaving(false);
    }
  };

  const pickerStudents = useMemo(() => {
    const q = studentPickerQuery.trim().toLowerCase();
    const list = allStudents.filter((s) => s.is_archived !== 1);
    if (!q) return list.slice(0, 60);
    return list
      .filter((s) =>
        `${s.first_name} ${s.last_name} ${s.student_code} ${s.grade_level} ${s.guardian_name || ''}`.toLowerCase().includes(q)
      )
      .slice(0, 60);
  }, [allStudents, studentPickerQuery]);

  return (
    <div className="space-y-6">
      {error && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="text-xs font-semibold underline">Dismiss</button>
        </div>
      )}
      {notice && (
        <div className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-xs font-semibold underline">Dismiss</button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-medium">
            <Contact2 className="w-4 h-4 stroke-[1.75] text-slate-700" />
            Parent / Guardian Households
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">{summary.totalHouseholds}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-medium">
            <Users className="w-4 h-4 stroke-[1.75] text-slate-700" />
            Linked Students / Wards
          </div>
          <p className="mt-1.5 text-2xl font-bold text-[#047857] tabular-nums">{totalWards}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-medium">
            <ClipboardCheck className="w-4 h-4 stroke-[1.75] text-slate-700" />
            Aggregate Ward Balance
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
            GH₵ {totalUnpaid.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-[#faf8f3] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Parents &amp; Legal Guardians Directory</h3>
            <p className="text-xs text-slate-500">Sibling groupings, one-login Parent Portal sync, fee balances, and editable family contacts.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search guardian, phone, ward..."
                className="pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
              />
            </div>
            {canEdit && (
              <button
                type="button"
                onClick={() => void openLinkSiblingsModal()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg"
              >
                <Link2 className="w-3.5 h-3.5" />
                Link Siblings / Family
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading parents directory...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-[#faf8f3] text-xs font-semibold text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Guardian</th>
                  <th className="py-3 px-4">Contact Phone &amp; Email</th>
                  <th className="py-3 px-4">Linked Children / Siblings</th>
                  <th className="py-3 px-4 text-right">Ward Fee Balance</th>
                  <th className="py-3 px-4">Portal</th>
                  {canEdit && <th className="py-3 px-4 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                      No parent or guardian records found.
                    </td>
                  </tr>
                ) : (
                  filtered.map((entry) => (
                    <tr key={entry.key} className="hover:bg-[#faf8f3]/70">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">{entry.guardian_name || 'Parent / Guardian'}</p>
                        {entry.wards.length > 1 && (
                          <span className="inline-block mt-1 px-2 py-0.5 text-[10px] font-bold uppercase rounded bg-emerald-100 text-emerald-800">
                            {entry.wards.length} Siblings Linked
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        <p className="font-medium text-slate-800">{entry.guardian_phone || '—'}</p>
                        <p>{entry.guardian_email || 'No email recorded'}</p>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-col gap-1.5">
                          {entry.wards.map((w) => (
                            <div key={w.student_id} className="flex items-center justify-between gap-2 text-xs">
                              <div className="flex items-center gap-2">
                                <Avatar photoUrl={w.photo_url} name={`${w.first_name} ${w.last_name}`} size="xs" />
                                <span className="font-medium text-slate-800">{w.first_name} {w.last_name}</span>
                                <span className="text-slate-500">({w.grade_level})</span>
                              </div>
                              {canEdit && entry.wards.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => void handleUnlinkChild(w.student_id, `${w.first_name} ${w.last_name}`)}
                                  className="text-[10px] text-rose-600 hover:underline"
                                  title="Unlink from sibling group"
                                >
                                  Unlink
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-semibold tabular-nums text-slate-900">
                        GH₵ {Number(entry.total_unpaid_balance || 0).toFixed(2)}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 text-xs font-semibold rounded-md border ${
                            entry.has_portal_account
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {entry.has_portal_account ? 'Portal Active' : 'Contact Only'}
                        </span>
                      </td>
                      {canEdit && (
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void openLinkSiblingsModal(entry)}
                              title="Link more siblings or sync Parent Portal"
                              className="p-1.5 text-slate-600 hover:text-[#047857] hover:bg-emerald-50 rounded-md"
                            >
                              <Link2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEdit(entry)}
                              title="Edit guardian details"
                              className="p-1.5 text-slate-600 hover:text-[#047857] hover:bg-emerald-50 rounded-md"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))
                )}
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
          noun="households"
        />
      </div>

      <Modal
        open={Boolean(editingEntry)}
        onClose={() => setEditingEntry(null)}
        title="Edit Parent / Guardian Contact"
        subtitle="Updates contact information across all linked wards in this household."
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Guardian Full Name *</label>
            <input
              required
              value={form.guardian_name}
              onChange={(e) => setForm((p) => ({ ...p, guardian_name: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Guardian Phone / WhatsApp *</label>
            <input
              required
              value={form.guardian_phone}
              onChange={(e) => setForm((p) => ({ ...p, guardian_phone: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Email Address</label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setEditingEntry(null)} className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-semibold bg-[#047857] hover:bg-[#065f46] text-white rounded-lg disabled:opacity-60">
              {saving ? 'Saving...' : 'Update Guardian'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={linkModalOpen}
        onClose={() => setLinkModalOpen(false)}
        title="Link Siblings &amp; Parent Family Account"
        subtitle="Connect children from the same parent or guardian so one family record and one Parent Portal login manages all siblings."
      >
        <form onSubmit={handleLinkSiblings} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Primary Parent / Guardian Name *</label>
              <input
                required
                value={linkForm.guardian_name}
                onChange={(e) => setLinkForm((p) => ({ ...p, guardian_name: e.target.value }))}
                placeholder="e.g. Mr. Kwame Mensah"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Guardian Phone / WhatsApp</label>
              <input
                value={linkForm.guardian_phone}
                onChange={(e) => setLinkForm((p) => ({ ...p, guardian_phone: e.target.value }))}
                placeholder="+233 24 000 0000"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Parent Portal Email</label>
              <input
                type="email"
                value={linkForm.guardian_email}
                onChange={(e) => setLinkForm((p) => ({ ...p, guardian_email: e.target.value }))}
                placeholder="parent@family.com (auto-generated if blank)"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Co-Parent / Mother Name</label>
              <input
                value={linkForm.mother_name}
                onChange={(e) => setLinkForm((p) => ({ ...p, mother_name: e.target.value }))}
                placeholder="Optional second guardian"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700">
                Select Children / Siblings to Link ({selectedSiblingIds.length} selected)
              </label>
              <input
                type="text"
                value={studentPickerQuery}
                onChange={(e) => setStudentPickerQuery(e.target.value)}
                placeholder="Filter by student name, ID, class..."
                className="px-2.5 py-1 text-xs border border-slate-300 rounded-lg w-56"
              />
            </div>
            <div className="max-h-52 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
              {pickerStudents.map((st) => {
                const checked = selectedSiblingIds.includes(st.id);
                return (
                  <label key={st.id} className="px-3 py-2 flex items-center justify-between gap-3 text-xs hover:bg-slate-50 cursor-pointer">
                    <div className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedSiblingIds((prev) =>
                            checked ? prev.filter((id) => id !== st.id) : [...prev, st.id]
                          )
                        }
                        className="rounded border-slate-300 text-[#047857]"
                      />
                      <span className="font-semibold text-slate-900">
                        {st.first_name} {st.last_name}
                      </span>
                      <span className="font-mono text-slate-500">
                        {st.student_code} · {st.grade_level}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-500 truncate max-w-[160px]">
                      {st.guardian_name || 'No guardian yet'}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200 space-y-2">
            <label className="flex items-center gap-2 text-xs font-semibold text-emerald-950 cursor-pointer">
              <input
                type="checkbox"
                checked={linkForm.create_or_sync_portal_account}
                onChange={(e) => setLinkForm((p) => ({ ...p, create_or_sync_portal_account: e.target.checked }))}
                className="rounded border-emerald-300 text-[#047857]"
              />
              Create or sync unified Parent Portal login across all selected siblings
            </label>
            {linkForm.create_or_sync_portal_account && (
              <input
                type="text"
                value={linkForm.portal_password}
                onChange={(e) => setLinkForm((p) => ({ ...p, portal_password: e.target.value }))}
                placeholder="Optional new Parent Portal password (min 6 chars; leave blank to keep existing)"
                className="w-full px-3 py-1.5 text-xs bg-white border border-emerald-200 rounded-lg"
              />
            )}
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setLinkModalOpen(false)} className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg">
              Cancel
            </button>
            <button
              type="submit"
              disabled={linking || selectedSiblingIds.length === 0}
              className="px-4 py-2 text-xs font-semibold bg-[#047857] hover:bg-[#065f46] text-white rounded-lg disabled:opacity-60"
            >
              {linking ? 'Linking Siblings...' : `Link ${selectedSiblingIds.length} Sibling(s)`}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

/* ============================================================================
 * 6. ACADEMIC DEPARTMENTS & FACULTIES VIEW
 * ============================================================================ */
export function DepartmentsFacultiesView({
  canCreate,
  canEdit,
  canDelete,
}: {
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
}) {
  const [departments, setDepartments] = useState<SchoolDepartment[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingDept, setEditingDept] = useState<SchoolDepartment | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    code: '',
    hod_teacher_id: '',
    hod_name: '',
    faculty_group: 'Core Academics',
    description: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [deptList, teacherList] = await Promise.all([
        api.getDepartments(),
        api.getTeachers().catch(() => [] as Teacher[]),
      ]);
      setDepartments(deptList);
      setTeachers(teacherList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load academic departments');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return departments;
    return departments.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.code.toLowerCase().includes(q) ||
        (d.hod_name || '').toLowerCase().includes(q) ||
        (d.faculty_group || '').toLowerCase().includes(q)
    );
  }, [departments, search]);

  const openAdd = () => {
    setEditingDept(null);
    setForm({
      name: '',
      code: '',
      hod_teacher_id: '',
      hod_name: '',
      faculty_group: 'Core Academics',
      description: '',
    });
    setModalOpen(true);
  };

  const openEdit = (dept: SchoolDepartment) => {
    setEditingDept(dept);
    setForm({
      name: dept.name,
      code: dept.code || '',
      hod_teacher_id: dept.hod_teacher_id ? String(dept.hod_teacher_id) : '',
      hod_name: dept.hod_name || '',
      faculty_group: dept.faculty_group || 'Core Academics',
      description: dept.description || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const hod = teachers.find((t) => String(t.id) === form.hod_teacher_id);
      const payload = {
        name: form.name.trim(),
        code: form.code.trim().toUpperCase(),
        hod_teacher_id: hod ? hod.id : null,
        hod_name: hod ? `${hod.first_name} ${hod.last_name}` : form.hod_name.trim(),
        faculty_group: form.faculty_group,
        description: form.description.trim(),
      };
      if (editingDept) {
        await api.updateDepartment(editingDept.id, payload);
        setNotice(`Department "${payload.name}" updated.`);
      } else {
        await api.createDepartment(payload);
        setNotice(`Department "${payload.name}" created.`);
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save department');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (dept: SchoolDepartment) => {
    try {
      await api.deleteDepartment(dept.id);
      setNotice(`Removed department "${dept.name}".`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete department');
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="text-xs font-semibold underline">Dismiss</button>
        </div>
      )}
      {notice && (
        <div className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-xs font-semibold underline">Dismiss</button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-medium">
            <Building className="w-4 h-4 stroke-[1.75] text-slate-700" />
            Departments &amp; Faculties
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">{departments.length}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-medium">
            <Users className="w-4 h-4 stroke-[1.75] text-slate-700" />
            Assigned Heads (HODs)
          </div>
          <p className="mt-1.5 text-2xl font-bold text-[#047857] tabular-nums">
            {departments.filter((d) => Boolean(d.hod_name)).length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-medium">
            <ClipboardCheck className="w-4 h-4 stroke-[1.75] text-slate-700" />
            Active Teaching Staff
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
            {teachers.filter((t) => (t.staff_type || 'Teaching') === 'Teaching').length}
          </p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-[#faf8f3] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Academic Departments &amp; Faculties</h3>
            <p className="text-xs text-slate-500">Organize faculty groups, department codes, and Head of Department assignments.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search department, HOD, code..."
                className="pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
              />
            </div>
            {canCreate && (
              <button
                type="button"
                onClick={openAdd}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#047857] hover:bg-[#065f46] text-white rounded-lg whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" /> Add Department
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading academic departments...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-[#faf8f3] text-xs font-semibold text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Department &amp; Mandate</th>
                  <th className="py-3 px-4">Faculty Group</th>
                  <th className="py-3 px-4">Head of Department (HOD)</th>
                  {(canEdit || canDelete) && <th className="py-3 px-4 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-sm text-slate-500">
                      No departments created yet.
                    </td>
                  </tr>
                ) : (
                  filtered.map((dept) => (
                    <tr key={dept.id} className="hover:bg-[#faf8f3]/70">
                      <td className="py-3 px-4 font-mono text-xs font-bold text-[#047857]">{dept.code || 'DEPT'}</td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">{dept.name}</p>
                        {dept.description && <p className="text-xs text-slate-500 line-clamp-1">{dept.description}</p>}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">{dept.faculty_group}</td>
                      <td className="py-3 px-4 font-medium text-slate-800">{dept.hod_name || 'Unassigned'}</td>
                      {(canEdit || canDelete) && (
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => openEdit(dept)}
                                title="Edit department"
                                className="p-1.5 text-slate-600 hover:text-[#047857] hover:bg-emerald-50 rounded-md"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => handleDelete(dept)}
                                title="Delete department"
                                className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-md"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingDept ? `Edit Department — ${editingDept.name}` : 'Create Academic Department'}
        subtitle="Assign faculty grouping, code, and Head of Department."
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Department Name *</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="e.g. Science & Mathematics"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Code</label>
              <input
                value={form.code}
                onChange={(e) => setForm((p) => ({ ...p, code: e.target.value }))}
                placeholder="e.g. SCI-MATH"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Faculty Group</label>
              <select
                value={form.faculty_group}
                onChange={(e) => setForm((p) => ({ ...p, faculty_group: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Core Academics">Core Academics</option>
                <option value="STEM & Computing">STEM &amp; Computing</option>
                <option value="Languages & Humanities">Languages &amp; Humanities</option>
                <option value="Creative Arts & Vocational">Creative Arts &amp; Vocational</option>
                <option value="Early Childhood">Early Childhood</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Head of Department (HOD)</label>
              <select
                value={form.hod_teacher_id}
                onChange={(e) => {
                  const t = teachers.find((x) => String(x.id) === e.target.value);
                  setForm((p) => ({
                    ...p,
                    hod_teacher_id: e.target.value,
                    hod_name: t ? `${t.first_name} ${t.last_name}` : p.hod_name,
                  }));
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select Teacher HOD...</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.first_name} {t.last_name} ({t.department || t.designation || t.staff_type})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Academic Mandate / Description</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-semibold bg-[#047857] hover:bg-[#065f46] text-white rounded-lg disabled:opacity-60">
              {saving ? 'Saving...' : editingDept ? 'Save Department' : 'Create Department'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
