import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BedDouble,
  BookMarked,
  Bus,
  CheckCircle2,
  MapPin,
  Minus,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { api } from '../api';
import type {
  HostelAllocation,
  HostelRoom,
  InventoryItem,
  LibraryBook,
  LibraryLoan,
  Student,
  TransportAssignment,
  TransportRoute,
} from '../types';
import { Modal } from './Modal';

export function LibraryView({
  isStudentOrParent = false,
  canCreate = false,
  canEdit = false,
  canDelete = false,
}: {
  isStudentOrParent?: boolean;
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
}) {
  const [books, setBooks] = useState<LibraryBook[]>([]);
  const [loans, setLoans] = useState<LibraryLoan[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [tab, setTab] = useState<'catalog' | 'loans'>('catalog');
  const [bookModal, setBookModal] = useState(false);
  const [editingBook, setEditingBook] = useState<LibraryBook | null>(null);
  const [loanModal, setLoanModal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bookForm, setBookForm] = useState({
    isbn: '',
    title: '',
    author: '',
    category: 'Textbook',
    total_copies: '10',
    shelf_location: 'Shelf A-1',
  });
  const [loanForm, setLoanForm] = useState({
    book_id: '',
    student_id: '',
    due_date: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
  });

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [bData, lData, sData] = await Promise.all([
        api.getLibraryBooks(),
        api.getLibraryLoans(),
        api.getStudents().catch(() => [] as Student[]),
      ]);
      setBooks(bData);
      setLoans(lData);
      setStudents(sData);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load library data');
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function openAddBook() {
    setEditingBook(null);
    setBookForm({ isbn: '', title: '', author: '', category: 'Textbook', total_copies: '10', shelf_location: 'Shelf A-1' });
    setBookModal(true);
  }

  function openEditBook(b: LibraryBook) {
    setEditingBook(b);
    setBookForm({
      isbn: b.isbn || '',
      title: b.title || '',
      author: b.author || '',
      category: b.category || 'Textbook',
      total_copies: String(b.total_copies || 1),
      shelf_location: b.shelf_location || 'Shelf A-1',
    });
    setBookModal(true);
  }

  async function handleSaveBook(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const payload = {
        ...bookForm,
        total_copies: Number(bookForm.total_copies || 1),
      };
      if (editingBook) {
        await api.updateLibraryBook(editingBook.id, payload);
      } else {
        await api.createLibraryBook(payload);
      }
      setBookModal(false);
      setEditingBook(null);
      setBookForm({ isbn: '', title: '', author: '', category: 'Textbook', total_copies: '10', shelf_location: 'Shelf A-1' });
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save book');
    }
  }

  async function handleIssueLoan(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.issueLibraryLoan({
        book_id: Number(loanForm.book_id),
        student_id: Number(loanForm.student_id),
        due_date: loanForm.due_date,
      });
      setLoanModal(false);
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to issue book loan');
    }
  }

  async function handleReturnLoan(id: number) {
    await api.returnLibraryLoan(id);
    await loadData();
  }

  async function handleDeleteBook(id: number) {
    await api.deleteLibraryBook(id);
    await loadData();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setTab('catalog')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
              tab === 'catalog' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Book Catalog ({books.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('loans')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
              tab === 'loans' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Lending &amp; Returns ({loans.length})
          </button>
        </div>

        {!isStudentOrParent && canCreate && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const avail = books.filter((b) => b.available_copies > 0);
                setLoanForm({
                  book_id: avail[0] ? String(avail[0].id) : '',
                  student_id: students[0] ? String(students[0].id) : '',
                  due_date: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
                });
                setLoanModal(true);
              }}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              Issue Book Loan
            </button>
            <button
              type="button"
              onClick={openAddBook}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Add Book</span>
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-3 rounded-lg">{error}</div>
      )}

      {tab === 'catalog' ? (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          {books.length === 0 ? (
            <div className="py-12 text-center">
              <BookMarked className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="mt-2 text-xs text-slate-500">No books in library catalog.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-[#faf8f3] text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4">ISBN</th>
                    <th className="py-2.5 px-4">Title &amp; Author</th>
                    <th className="py-2.5 px-4">Category</th>
                    <th className="py-2.5 px-4">Shelf</th>
                    <th className="py-2.5 px-4 text-right">Available / Total</th>
                    {(canEdit || canDelete) && !isStudentOrParent && <th className="py-2.5 px-4 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {books.map((b) => (
                    <tr key={b.id} className="hover:bg-[#faf8f3]/70">
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-500">{b.isbn}</td>
                      <td className="py-2.5 px-4">
                        <p className="font-medium text-slate-900">{b.title}</p>
                        <p className="text-xs text-slate-500">{b.author}</p>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600">{b.category}</td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{b.shelf_location}</td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                        <span className={b.available_copies > 0 ? 'text-[#047857] font-semibold' : 'text-red-700 font-semibold'}>
                          {b.available_copies}
                        </span>{' '}
                        / {b.total_copies}
                      </td>
                      {(canEdit || canDelete) && !isStudentOrParent && (
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => openEditBook(b)}
                                title="Edit book"
                                className="p-1.5 text-slate-500 hover:text-[#047857] hover:bg-emerald-50 rounded"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => handleDeleteBook(b.id)}
                                title="Delete book"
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
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Book</th>
                  <th className="py-2.5 px-4">Student</th>
                  <th className="py-2.5 px-4">Issued</th>
                  <th className="py-2.5 px-4">Due Date</th>
                  <th className="py-2.5 px-4">Status</th>
                  {!isStudentOrParent && canEdit && <th className="py-2.5 px-4 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {loans.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-medium text-slate-900">{l.book_title}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-700">
                      {l.student_name} <span className="font-mono text-slate-400">({l.student_code})</span>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-500">{l.issued_date}</td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{l.due_date}</td>
                    <td className="py-2.5 px-4 text-xs font-medium">
                      {l.status === 'Returned' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Returned {l.returned_date}</span>
                        </span>
                      ) : (
                        <span className="text-amber-700">{l.status}</span>
                      )}
                    </td>
                    {!isStudentOrParent && canEdit && (
                      <td className="py-2.5 px-4 text-right">
                        {l.status !== 'Returned' && (
                          <button
                            type="button"
                            onClick={() => handleReturnLoan(l.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#047857] bg-emerald-50 hover:bg-emerald-100 rounded"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Mark Returned</span>
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={bookModal}
        onClose={() => {
          setBookModal(false);
          setEditingBook(null);
        }}
        title={editingBook ? `Edit Book · ${editingBook.title}` : 'Add Book to Catalog'}
      >
        <form onSubmit={handleSaveBook} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ISBN</label>
              <input
                type="text"
                value={bookForm.isbn}
                onChange={(e) => setBookForm({ ...bookForm, isbn: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <input
                type="text"
                value={bookForm.category}
                onChange={(e) => setBookForm({ ...bookForm, category: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Book Title *</label>
              <input
                required
                type="text"
                value={bookForm.title}
                onChange={(e) => setBookForm({ ...bookForm, title: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Author *</label>
              <input
                required
                type="text"
                value={bookForm.author}
                onChange={(e) => setBookForm({ ...bookForm, author: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Shelf Location</label>
              <input
                type="text"
                value={bookForm.shelf_location}
                onChange={(e) => setBookForm({ ...bookForm, shelf_location: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Total Copies</label>
              <input
                type="number"
                min={1}
                value={bookForm.total_copies}
                onChange={(e) => setBookForm({ ...bookForm, total_copies: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => {
                setBookModal(false);
                setEditingBook(null);
              }}
              className="px-4 py-2 text-xs text-slate-700"
            >
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] rounded-lg">
              {editingBook ? 'Update Book' : 'Save Book'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={loanModal} onClose={() => setLoanModal(false)} title="Issue Library Book">
        <form onSubmit={handleIssueLoan} className="space-y-4">
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Book</label>
              <select
                required
                value={loanForm.book_id}
                onChange={(e) => setLoanForm({ ...loanForm, book_id: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                {books.filter((b) => b.available_copies > 0).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title} ({b.available_copies} avail)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Student</label>
              <select
                required
                value={loanForm.student_id}
                onChange={(e) => setLoanForm({ ...loanForm, student_id: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.student_code} — {s.first_name} {s.last_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Due Date</label>
              <input
                required
                type="date"
                value={loanForm.due_date}
                onChange={(e) => setLoanForm({ ...loanForm, due_date: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setLoanModal(false)} className="px-4 py-2 text-xs text-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] rounded-lg">
              Issue Loan
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function TransportView({
  isStudentOrParent = false,
  canCreate = false,
  canEdit,
  canDelete = false,
  onOpenMap,
}: {
  isStudentOrParent?: boolean;
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  onOpenMap?: () => void;
}) {
  const allowEdit = (canEdit ?? canCreate) && !isStudentOrParent;
  const [routes, setRoutes] = useState<TransportRoute[]>([]);
  const [assignments, setAssignments] = useState<TransportAssignment[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [routeModal, setRouteModal] = useState(false);
  const [editingRoute, setEditingRoute] = useState<TransportRoute | null>(null);
  const [assignModal, setAssignModal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [routeForm, setRouteForm] = useState({
    route_name: '',
    vehicle_no: '',
    driver_name: '',
    driver_phone: '',
    stops: '',
    term_fee: '350',
    capacity: '32',
  });
  const [assignForm, setAssignForm] = useState({
    route_id: '',
    student_id: '',
    pickup_stop: '',
  });

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [rData, aData, sData] = await Promise.all([
        api.getTransportRoutes(),
        api.getTransportAssignments(),
        api.getStudents().catch(() => [] as Student[]),
      ]);
      setRoutes(rData);
      setAssignments(aData);
      setStudents(sData);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load transport routes');
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function openAddRoute() {
    setEditingRoute(null);
    setRouteForm({ route_name: '', vehicle_no: '', driver_name: '', driver_phone: '', stops: '', term_fee: '350', capacity: '32' });
    setRouteModal(true);
  }

  function openEditRoute(r: TransportRoute) {
    setEditingRoute(r);
    setRouteForm({
      route_name: r.route_name || '',
      vehicle_no: r.vehicle_no || '',
      driver_name: r.driver_name || '',
      driver_phone: r.driver_phone || '',
      stops: r.stops || '',
      term_fee: String(r.term_fee ?? 350),
      capacity: String(r.capacity ?? 32),
    });
    setRouteModal(true);
  }

  async function handleSaveRoute(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      ...routeForm,
      term_fee: Number(routeForm.term_fee || 0),
      capacity: Number(routeForm.capacity || 30),
    };
    if (editingRoute) {
      await api.updateTransportRoute(editingRoute.id, payload);
    } else {
      await api.createTransportRoute(payload);
    }
    setRouteModal(false);
    setEditingRoute(null);
    setRouteForm({ route_name: '', vehicle_no: '', driver_name: '', driver_phone: '', stops: '', term_fee: '350', capacity: '32' });
    await loadData();
  }

  async function handleAssign(e: React.FormEvent) {
    e.preventDefault();
    await api.assignTransport({
      route_id: Number(assignForm.route_id),
      student_id: Number(assignForm.student_id),
      pickup_stop: assignForm.pickup_stop,
    });
    setAssignModal(false);
    await loadData();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <p className="text-sm text-slate-600 dark:text-slate-400">
          School bus routes, drivers, term transport fees, and rider allocations.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {onOpenMap && (
            <button
              type="button"
              onClick={onOpenMap}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#047857] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 rounded-lg whitespace-nowrap"
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>Live Bus Route Map</span>
            </button>
          )}
          {!isStudentOrParent && canCreate && (
            <>
              <button
                type="button"
                onClick={() => {
                  setAssignForm({
                    route_id: routes[0] ? String(routes[0].id) : '',
                    student_id: students[0] ? String(students[0].id) : '',
                    pickup_stop: '',
                  });
                  setAssignModal(true);
                }}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
              >
                Assign Student Rider
              </button>
              <button
                type="button"
                onClick={openAddRoute}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Add Bus Route</span>
              </button>
            </>
          )}
        </div>
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-3 rounded-lg">{error}</div>}

      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 flex items-center gap-2">
          <Bus className="w-4 h-4 text-[#047857]" />
          <h2 className="font-display text-sm font-semibold text-slate-900">Active Bus Routes</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-[#faf8f3] text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4">Route</th>
                <th className="py-2.5 px-4">Vehicle &amp; Driver</th>
                <th className="py-2.5 px-4">Stops</th>
                <th className="py-2.5 px-4 text-right">Term Fee</th>
                <th className="py-2.5 px-4 text-right">Riders</th>
                {(allowEdit || (canDelete && !isStudentOrParent)) && <th className="py-2.5 px-4 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {routes.map((r) => (
                <tr key={r.id} className="hover:bg-[#faf8f3]/70">
                  <td className="py-2.5 px-4 font-semibold text-slate-900">{r.route_name}</td>
                  <td className="py-2.5 px-4 text-xs">
                    <span className="font-mono text-slate-700">{r.vehicle_no}</span>
                    <span className="block text-slate-500">
                      {r.driver_name} · {r.driver_phone}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-600">{r.stops}</td>
                  <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">GH₵ {Number(r.term_fee || 0).toFixed(2)}</td>
                  <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                    {r.assigned_count ?? 0}/{r.capacity}
                  </td>
                  {(allowEdit || (canDelete && !isStudentOrParent)) && (
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {allowEdit && (
                          <button
                            type="button"
                            onClick={() => openEditRoute(r)}
                            title="Edit bus route"
                            className="p-1.5 text-slate-500 hover:text-[#047857] hover:bg-emerald-50 rounded"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        )}
                        {canDelete && !isStudentOrParent && (
                          <button
                            type="button"
                            onClick={() => api.deleteTransportRoute(r.id).then(loadData)}
                            title="Delete bus route"
                            className="p-1.5 text-slate-400 hover:text-red-700 rounded"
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
      </section>

      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200">
          <h2 className="font-display text-sm font-semibold text-slate-900">Student Transport Allocations</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4">Student</th>
                <th className="py-2.5 px-4">Class</th>
                <th className="py-2.5 px-4">Route</th>
                <th className="py-2.5 px-4">Pickup Stop</th>
                {canDelete && !isStudentOrParent && <th className="py-2.5 px-4 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {assignments.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-medium text-slate-900">
                    {a.student_name} <span className="font-mono text-xs text-slate-500">({a.student_code})</span>
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-600">{a.grade_level}</td>
                  <td className="py-2.5 px-4 text-xs text-slate-800">{a.route_name}</td>
                  <td className="py-2.5 px-4 text-xs text-slate-600">{a.pickup_stop}</td>
                  {canDelete && !isStudentOrParent && (
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => api.deleteTransportAssignment(a.id).then(loadData)}
                        className="p-1.5 text-slate-400 hover:text-red-700 rounded"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <Modal
        open={routeModal}
        onClose={() => {
          setRouteModal(false);
          setEditingRoute(null);
        }}
        title={editingRoute ? `Edit Bus Route · ${editingRoute.route_name}` : 'Add Bus Route'}
      >
        <form onSubmit={handleSaveRoute} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Route Name *</label>
              <input
                required
                type="text"
                value={routeForm.route_name}
                onChange={(e) => setRouteForm({ ...routeForm, route_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Vehicle Plate No</label>
              <input
                type="text"
                value={routeForm.vehicle_no}
                onChange={(e) => setRouteForm({ ...routeForm, vehicle_no: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Driver Name</label>
              <input
                type="text"
                value={routeForm.driver_name}
                onChange={(e) => setRouteForm({ ...routeForm, driver_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Driver Phone</label>
              <input
                type="text"
                value={routeForm.driver_phone}
                onChange={(e) => setRouteForm({ ...routeForm, driver_phone: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Term Fee</label>
              <input
                type="number"
                value={routeForm.term_fee}
                onChange={(e) => setRouteForm({ ...routeForm, term_fee: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Capacity</label>
              <input
                type="number"
                value={routeForm.capacity}
                onChange={(e) => setRouteForm({ ...routeForm, capacity: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Stops</label>
              <input
                type="text"
                value={routeForm.stops}
                onChange={(e) => setRouteForm({ ...routeForm, stops: e.target.value })}
                placeholder="Circle · Kaneshie · Campus Gate"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => {
                setRouteModal(false);
                setEditingRoute(null);
              }}
              className="px-4 py-2 text-xs text-slate-700"
            >
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] rounded-lg">
              {editingRoute ? 'Update Route' : 'Save Route'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={assignModal} onClose={() => setAssignModal(false)} title="Assign Student to Bus Route">
        <form onSubmit={handleAssign} className="space-y-4">
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Bus Route</label>
              <select
                required
                value={assignForm.route_id}
                onChange={(e) => setAssignForm({ ...assignForm, route_id: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                {routes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.route_name} ({r.vehicle_no})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Student</label>
              <select
                required
                value={assignForm.student_id}
                onChange={(e) => setAssignForm({ ...assignForm, student_id: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.student_code} — {s.first_name} {s.last_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Pickup Stop</label>
              <input
                required
                type="text"
                value={assignForm.pickup_stop}
                onChange={(e) => setAssignForm({ ...assignForm, pickup_stop: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setAssignModal(false)} className="px-4 py-2 text-xs text-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] rounded-lg">
              Assign Rider
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function HostelView({
  isStudentOrParent = false,
  canCreate = false,
  canEdit,
  canDelete = false,
}: {
  isStudentOrParent?: boolean;
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
}) {
  const allowEdit = (canEdit ?? canCreate) && !isStudentOrParent;
  const [rooms, setRooms] = useState<HostelRoom[]>([]);
  const [allocations, setAllocations] = useState<HostelAllocation[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [roomModal, setRoomModal] = useState(false);
  const [editingRoom, setEditingRoom] = useState<HostelRoom | null>(null);
  const [allocModal, setAllocModal] = useState(false);
  const [roomForm, setRoomForm] = useState({
    hostel_name: 'Unity Hall',
    room_no: '101',
    gender_group: 'Girls',
    capacity: '6',
    term_fee: '650',
    warden_name: '',
  });
  const [allocForm, setAllocForm] = useState({ room_id: '', student_id: '', bed_no: 'Bed 1' });

  const loadData = useCallback(async () => {
    const [rData, aData, sData] = await Promise.all([
      api.getHostelRooms(),
      api.getHostelAllocations(),
      api.getStudents().catch(() => [] as Student[]),
    ]);
    setRooms(rData);
    setAllocations(aData);
    setStudents(sData);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function openAddRoom() {
    setEditingRoom(null);
    setRoomForm({
      hostel_name: 'Unity Hall',
      room_no: '101',
      gender_group: 'Girls',
      capacity: '6',
      term_fee: '650',
      warden_name: '',
    });
    setRoomModal(true);
  }

  function openEditRoom(r: HostelRoom) {
    setEditingRoom(r);
    setRoomForm({
      hostel_name: r.hostel_name || 'Unity Hall',
      room_no: r.room_no || '',
      gender_group: r.gender_group || 'Girls',
      capacity: String(r.capacity ?? 6),
      term_fee: String(r.term_fee ?? 650),
      warden_name: r.warden_name || '',
    });
    setRoomModal(true);
  }

  async function handleSaveRoom(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      ...roomForm,
      capacity: Number(roomForm.capacity || 4),
      term_fee: Number(roomForm.term_fee || 0),
    };
    if (editingRoom) {
      await api.updateHostelRoom(editingRoom.id, payload);
    } else {
      await api.createHostelRoom(payload);
    }
    setRoomModal(false);
    setEditingRoom(null);
    await loadData();
  }

  async function handleAllocate(e: React.FormEvent) {
    e.preventDefault();
    await api.allocateHostel({
      room_id: Number(allocForm.room_id),
      student_id: Number(allocForm.student_id),
      bed_no: allocForm.bed_no,
    });
    setAllocModal(false);
    await loadData();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <p className="text-sm text-slate-600">Dormitory rooms, bed occupancy, wardens, and student boarding allocations.</p>
        {!isStudentOrParent && canCreate && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setAllocForm({
                  room_id: rooms[0] ? String(rooms[0].id) : '',
                  student_id: students[0] ? String(students[0].id) : '',
                  bed_no: 'Bed 1',
                });
                setAllocModal(true);
              }}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              Allocate Bed
            </button>
            <button
              type="button"
              onClick={openAddRoom}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Add Dorm Room</span>
            </button>
          </div>
        )}
      </div>

      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 flex items-center gap-2">
          <BedDouble className="w-4 h-4 text-[#047857]" />
          <h2 className="font-display text-sm font-semibold text-slate-900">Dormitory Rooms</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-[#faf8f3] text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4">Hostel &amp; Room</th>
                <th className="py-2.5 px-4">Group</th>
                <th className="py-2.5 px-4">Warden</th>
                <th className="py-2.5 px-4 text-right">Term Fee</th>
                <th className="py-2.5 px-4 text-right">Occupancy</th>
                {allowEdit && <th className="py-2.5 px-4 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {rooms.map((r) => (
                <tr key={r.id} className="hover:bg-[#faf8f3]/70">
                  <td className="py-2.5 px-4 font-semibold text-slate-900">
                    {r.hostel_name} · Room {r.room_no}
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-600">{r.gender_group}</td>
                  <td className="py-2.5 px-4 text-xs text-slate-600">{r.warden_name || '—'}</td>
                  <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">GH₵ {Number(r.term_fee || 0).toFixed(2)}</td>
                  <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                    {r.occupied_count ?? 0}/{r.capacity}
                  </td>
                  {allowEdit && (
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => openEditRoom(r)}
                        title="Edit dormitory room"
                        className="p-1.5 text-slate-500 hover:text-[#047857] hover:bg-emerald-50 rounded"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200">
          <h2 className="font-display text-sm font-semibold text-slate-900">Boarder Allocations</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4">Student</th>
                <th className="py-2.5 px-4">Hostel · Room</th>
                <th className="py-2.5 px-4">Bed</th>
                {canDelete && !isStudentOrParent && <th className="py-2.5 px-4 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {allocations.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-medium text-slate-900">
                    {a.student_name} <span className="font-mono text-xs text-slate-500">({a.student_code})</span>
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-700">
                    {a.hostel_name} · Room {a.room_no}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{a.bed_no}</td>
                  {canDelete && !isStudentOrParent && (
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => api.deleteHostelAllocation(a.id).then(loadData)}
                        className="p-1.5 text-slate-400 hover:text-red-700 rounded"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <Modal
        open={roomModal}
        onClose={() => {
          setRoomModal(false);
          setEditingRoom(null);
        }}
        title={editingRoom ? `Edit Dormitory Room · ${editingRoom.room_no}` : 'Add Dormitory Room'}
      >
        <form onSubmit={handleSaveRoom} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Hostel Name *</label>
              <input
                required
                type="text"
                value={roomForm.hostel_name}
                onChange={(e) => setRoomForm({ ...roomForm, hostel_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Room No *</label>
              <input
                required
                type="text"
                value={roomForm.room_no}
                onChange={(e) => setRoomForm({ ...roomForm, room_no: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Group</label>
              <select
                value={roomForm.gender_group}
                onChange={(e) => setRoomForm({ ...roomForm, gender_group: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                <option>Girls</option>
                <option>Boys</option>
                <option>Mixed</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Warden Name</label>
              <input
                type="text"
                value={roomForm.warden_name}
                onChange={(e) => setRoomForm({ ...roomForm, warden_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Bed Capacity</label>
              <input
                type="number"
                value={roomForm.capacity}
                onChange={(e) => setRoomForm({ ...roomForm, capacity: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Term Boarding Fee</label>
              <input
                type="number"
                value={roomForm.term_fee}
                onChange={(e) => setRoomForm({ ...roomForm, term_fee: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => {
                setRoomModal(false);
                setEditingRoom(null);
              }}
              className="px-4 py-2 text-xs text-slate-700"
            >
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] rounded-lg">
              {editingRoom ? 'Update Room' : 'Save Room'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={allocModal} onClose={() => setAllocModal(false)} title="Allocate Student Bed">
        <form onSubmit={handleAllocate} className="space-y-4">
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Dormitory Room</label>
              <select
                required
                value={allocForm.room_id}
                onChange={(e) => setAllocForm({ ...allocForm, room_id: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.hostel_name} · Room {r.room_no}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Student</label>
              <select
                required
                value={allocForm.student_id}
                onChange={(e) => setAllocForm({ ...allocForm, student_id: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.student_code} — {s.first_name} {s.last_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Bed Number</label>
              <input
                required
                type="text"
                value={allocForm.bed_no}
                onChange={(e) => setAllocForm({ ...allocForm, bed_no: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setAllocModal(false)} className="px-4 py-2 text-xs text-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] rounded-lg">
              Allocate Bed
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function InventoryView({
  canCreate = false,
  canEdit = false,
  canDelete = false,
}: {
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
}) {
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [form, setForm] = useState({
    item_code: '',
    name: '',
    category: 'Classroom Supplies',
    quantity: '25',
    unit: 'units',
    reorder_level: '10',
    location: 'Main Store',
    unit_cost: '15',
  });

  const loadData = useCallback(async () => {
    setItems(await api.getInventoryItems());
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function openAddItem() {
    setEditingItem(null);
    setForm({
      item_code: '',
      name: '',
      category: 'Classroom Supplies',
      quantity: '25',
      unit: 'units',
      reorder_level: '10',
      location: 'Main Store',
      unit_cost: '15',
    });
    setModalOpen(true);
  }

  function openEditItem(item: InventoryItem) {
    setEditingItem(item);
    setForm({
      item_code: item.item_code || '',
      name: item.name || '',
      category: item.category || 'Classroom Supplies',
      quantity: String(item.quantity ?? 0),
      unit: item.unit || 'units',
      reorder_level: String(item.reorder_level ?? 5),
      location: item.location || 'Main Store',
      unit_cost: String(item.unit_cost ?? 0),
    });
    setModalOpen(true);
  }

  async function handleSaveItem(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      ...form,
      quantity: Number(form.quantity || 0),
      reorder_level: Number(form.reorder_level || 5),
      unit_cost: Number(form.unit_cost || 0),
    };
    if (editingItem) {
      await api.updateInventoryItem(editingItem.id, payload);
    } else {
      await api.createInventoryItem(payload);
    }
    setModalOpen(false);
    setEditingItem(null);
    setForm({
      item_code: '',
      name: '',
      category: 'Classroom Supplies',
      quantity: '25',
      unit: 'units',
      reorder_level: '10',
      location: 'Main Store',
      unit_cost: '15',
    });
    await loadData();
  }

  async function adjustQuantity(item: InventoryItem, delta: number) {
    const nextQty = Math.max(0, item.quantity + delta);
    await api.updateInventoryQuantity(item.id, nextQty);
    await loadData();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <p className="text-sm text-slate-600">
          Track textbooks, laboratory supplies, furniture, and reorder thresholds.
        </p>
        {canCreate && (
          <button
            type="button"
            onClick={openAddItem}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Add Inventory Item</span>
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {items.length === 0 ? (
          <div className="py-12 text-center">
            <Package className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="mt-2 text-xs text-slate-500">No inventory stock items recorded yet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-[#faf8f3] text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Code</th>
                  <th className="py-2.5 px-4">Item Name</th>
                  <th className="py-2.5 px-4">Category · Location</th>
                  <th className="py-2.5 px-4 text-right">Stock Level</th>
                  <th className="py-2.5 px-4">Status</th>
                  {(canEdit || canDelete) && <th className="py-2.5 px-4 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {items.map((item) => {
                  const low = item.quantity <= item.reorder_level;
                  return (
                    <tr key={item.id} className="hover:bg-[#faf8f3]/70">
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-500">{item.item_code}</td>
                      <td className="py-2.5 px-4 font-medium text-slate-900">{item.name}</td>
                      <td className="py-2.5 px-4 text-xs text-slate-600">
                        {item.category} · {item.location}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-slate-900">
                        {item.quantity} {item.unit}
                      </td>
                      <td className="py-2.5 px-4 text-xs font-medium">
                        {low ? (
                          <span className="inline-flex items-center gap-1 text-red-700">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>Low Stock (min {item.reorder_level})</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>In Stock</span>
                          </span>
                        )}
                      </td>
                      {(canEdit || canDelete) && (
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {canEdit && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => adjustQuantity(item, -1)}
                                  aria-label={`Decrease ${item.name} stock`}
                                  className="p-1.5 text-slate-600 hover:bg-slate-100 rounded border border-slate-200"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => adjustQuantity(item, 1)}
                                  aria-label={`Increase ${item.name} stock`}
                                  className="p-1.5 text-slate-600 hover:bg-slate-100 rounded border border-slate-200"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditItem(item)}
                                  title="Edit inventory item"
                                  className="p-1.5 text-slate-500 hover:text-[#047857] hover:bg-emerald-50 rounded"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                              </>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => api.deleteInventoryItem(item.id).then(loadData)}
                                className="p-1.5 text-slate-400 hover:text-red-700 rounded"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingItem(null);
        }}
        title={editingItem ? `Edit Inventory Item · ${editingItem.name}` : 'Add Inventory Item'}
      >
        <form onSubmit={handleSaveItem} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Item Code</label>
              <input
                type="text"
                value={form.item_code}
                onChange={(e) => setForm({ ...form, item_code: e.target.value })}
                placeholder="Auto-generated if blank"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <input
                type="text"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Item Name *</label>
              <input
                required
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Quantity</label>
              <input
                type="number"
                min={0}
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Unit</label>
              <input
                type="text"
                value={form.unit}
                onChange={(e) => setForm({ ...form, unit: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Reorder Level</label>
              <input
                type="number"
                min={0}
                value={form.reorder_level}
                onChange={(e) => setForm({ ...form, reorder_level: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Store Location</label>
              <input
                type="text"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => {
                setModalOpen(false);
                setEditingItem(null);
              }}
              className="px-4 py-2 text-xs text-slate-700"
            >
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] rounded-lg">
              {editingItem ? 'Update Item' : 'Save Item'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
