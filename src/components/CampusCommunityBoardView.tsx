import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  MapPin,
  Megaphone,
  PackageCheck,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  Trophy,
} from 'lucide-react';
import { api } from '../api';
import type { AuthUser, CommunityBoardCategory, CommunityBoardPost, LostFoundStatus } from '../types';
import { Modal } from './Modal';

interface CampusCommunityBoardViewProps {
  currentUser: AuthUser;
  canModerate: boolean;
}

const CATEGORY_TABS: Array<{ id: 'All' | CommunityBoardCategory; label: string }> = [
  { id: 'All', label: 'All Posts' },
  { id: 'announcement', label: 'Notices' },
  { id: 'event', label: 'Campus Events' },
  { id: 'lost_found', label: 'Lost & Found' },
  { id: 'club_notice', label: 'Club Notices' },
];

function formatPostCategory(cat: CommunityBoardCategory): string {
  if (cat === 'event') return 'Campus Event';
  if (cat === 'lost_found') return 'Lost & Found';
  if (cat === 'club_notice') return 'Club Notice';
  return 'Notice';
}

export function CampusCommunityBoardView({ currentUser, canModerate }: CampusCommunityBoardViewProps) {
  const [posts, setPosts] = useState<CommunityBoardPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'All' | CommunityBoardCategory>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | 'approved' | 'pending'>('All');
  const [query, setQuery] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState<{
    category: CommunityBoardCategory;
    title: string;
    description: string;
    author_contact: string;
    event_date: string;
    event_location: string;
    lost_found_status: LostFoundStatus;
    lost_found_item: string;
    location_found: string;
  }>({
    category: 'announcement',
    title: '',
    description: '',
    author_contact: currentUser.email || '',
    event_date: '',
    event_location: '',
    lost_found_status: 'lost',
    lost_found_item: '',
    location_found: '',
  });

  const loadPosts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getCommunityBoardPosts({
        category: categoryFilter !== 'All' ? categoryFilter : undefined,
        status: statusFilter !== 'All' ? statusFilter : undefined,
        q: query.trim() || undefined,
      });
      setPosts(data || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load community board posts');
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, statusFilter, query]);

  useEffect(() => {
    loadPosts();
  }, [loadPosts]);

  const counts = useMemo(() => {
    const lostOpen = posts.filter((p) => p.category === 'lost_found' && p.lost_found_status !== 'claimed').length;
    const claimed = posts.filter((p) => p.category === 'lost_found' && p.lost_found_status === 'claimed').length;
    const eventsCount = posts.filter((p) => p.category === 'event').length;
    return { total: posts.length, lostOpen, claimed, eventsCount };
  }, [posts]);

  async function handleCreatePost(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await api.createCommunityBoardPost({
        category: form.category,
        title: form.title,
        description: form.description,
        author_name: currentUser.fullName,
        author_role: currentUser.role,
        author_contact: form.author_contact,
        event_date: form.category === 'event' || form.category === 'club_notice' ? form.event_date : '',
        event_location: form.category === 'event' || form.category === 'club_notice' ? form.event_location : '',
        lost_found_status: form.category === 'lost_found' ? form.lost_found_status : undefined,
        lost_found_item: form.category === 'lost_found' ? form.lost_found_item : '',
        location_found: form.category === 'lost_found' ? form.location_found : '',
      });
      setCreateOpen(false);
      setForm({
        category: 'announcement',
        title: '',
        description: '',
        author_contact: currentUser.email || '',
        event_date: '',
        event_location: '',
        lost_found_status: 'lost',
        lost_found_item: '',
        location_found: '',
      });
      await loadPosts();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to publish community post');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMarkClaimed(post: CommunityBoardPost) {
    try {
      await api.updateCommunityBoardPostStatus(post.id, { lost_found_status: 'claimed' });
      await loadPosts();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to update lost & found status');
    }
  }

  async function handleApproveToggle(post: CommunityBoardPost, nextStatus: 'approved' | 'pending') {
    try {
      await api.updateCommunityBoardPostStatus(post.id, { status: nextStatus });
      await loadPosts();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to moderate post');
    }
  }

  async function handleDeletePost(id: number) {
    try {
      await api.deleteCommunityBoardPost(id);
      await loadPosts();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to delete post');
    }
  }

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search items, events, notices..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#047857]"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto">
            {CATEGORY_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategoryFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  categoryFilter === tab.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {canModerate && (
            <select
              aria-label="Moderation status filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'All' | 'approved' | 'pending')}
              className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200"
            >
              <option value="All">All Statuses</option>
              <option value="approved">Approved Only</option>
              <option value="pending">Pending Moderation</option>
            </select>
          )}
        </div>

        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Post Notice or Lost Item</span>
        </button>
      </div>

      {/* Summary metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="px-5 py-3.5">
          <p className="text-xs text-slate-500">Total Board Posts</p>
          <p className="mt-1 text-lg font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {counts.total}
          </p>
        </div>
        <div className="px-5 py-3.5">
          <p className="text-xs text-slate-500">Upcoming Campus Events</p>
          <p className="mt-1 text-lg font-mono font-semibold text-[#047857] dark:text-emerald-400 tabular-nums">
            {counts.eventsCount}
          </p>
        </div>
        <div className="px-5 py-3.5">
          <p className="text-xs text-slate-500">Active Lost &amp; Found</p>
          <p className="mt-1 text-lg font-mono font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
            {counts.lostOpen}
          </p>
        </div>
        <div className="px-5 py-3.5">
          <p className="text-xs text-slate-500">Reclaimed Items</p>
          <p className="mt-1 text-lg font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {counts.claimed}
          </p>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-xs px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      {/* Feed */}
      {loading ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-xs text-slate-500">
          Loading campus bulletin board...
        </div>
      ) : posts.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl py-14 px-6 text-center">
          <Megaphone className="w-8 h-8 text-slate-300 mx-auto" />
          <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">No board entries match this view</h3>
          <p className="mt-1 text-xs text-slate-500">Share a student notice, upcoming campus event, or report a lost/found item.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {posts.map((post) => {
            const isLostFound = post.category === 'lost_found';
            const lfStatus = post.lost_found_status || 'found';
            return (
              <div
                key={post.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-semibold text-[#047857] dark:text-emerald-400">
                          {formatPostCategory(post.category)}
                        </span>
                        {isLostFound && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span
                              className={`font-semibold ${
                                lfStatus === 'claimed'
                                  ? 'text-emerald-700'
                                  : lfStatus === 'lost'
                                  ? 'text-red-700'
                                  : 'text-amber-700'
                              }`}
                            >
                              {lfStatus === 'claimed'
                                ? 'Claimed / Returned'
                                : lfStatus === 'lost'
                                ? 'Reported Lost'
                                : 'Found Item'}
                            </span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>{post.created_at?.slice(0, 10)}</span>
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
                        {post.title}
                      </h3>
                    </div>

                    {post.category === 'event' ? (
                      <Calendar className="w-4 h-4 text-[#047857] shrink-0 mt-1" />
                    ) : post.category === 'lost_found' ? (
                      <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-1" />
                    ) : post.category === 'club_notice' ? (
                      <Trophy className="w-4 h-4 text-indigo-600 shrink-0 mt-1" />
                    ) : (
                      <Megaphone className="w-4 h-4 text-slate-500 shrink-0 mt-1" />
                    )}
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {post.description}
                  </p>

                  {(post.event_date || post.event_location || post.lost_found_item || post.location_found) && (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                      {post.event_date && (
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          <span>{post.event_date}</span>
                        </span>
                      )}
                      {(post.event_location || post.location_found) && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-slate-400" />
                          <span>{post.event_location || post.location_found}</span>
                        </span>
                      )}
                      {post.lost_found_item && (
                        <span>
                          Item: <strong className="text-slate-800 dark:text-slate-200">{post.lost_found_item}</strong>
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <div className="text-slate-500 min-w-0">
                    <span className="font-medium text-slate-800 dark:text-slate-200">{post.author_name}</span>
                    {post.author_contact && (
                      <>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>{post.author_contact}</span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isLostFound && lfStatus !== 'claimed' && (canModerate || post.author_name === currentUser.fullName) && (
                      <button
                        type="button"
                        onClick={() => handleMarkClaimed(post)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#047857] bg-emerald-50 hover:bg-emerald-100 rounded-md"
                      >
                        <PackageCheck className="w-3.5 h-3.5" />
                        <span>Mark Claimed</span>
                      </button>
                    )}

                    {canModerate && post.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => handleApproveToggle(post, 'approved')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-md"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Approve</span>
                      </button>
                    )}

                    {(canModerate || post.author_name === currentUser.fullName) && (
                      <button
                        type="button"
                        onClick={() => handleDeletePost(post.id)}
                        title="Remove post"
                        className="p-1.5 text-slate-400 hover:text-red-700 rounded hover:bg-red-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Post Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Post to Campus Community Board"
        subtitle="Share an official campus event, club announcement, or Lost & Found report"
      >
        <form onSubmit={handleCreatePost} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Post Category</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value as CommunityBoardCategory })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                <option value="announcement">General Campus Notice</option>
                <option value="event">Campus Event (Synced to Calendar)</option>
                <option value="lost_found">Lost &amp; Found Register</option>
                <option value="club_notice">Club &amp; Society Notice</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Contact Info (Phone / Email)</label>
              <input
                type="text"
                value={form.author_contact}
                onChange={(e) => setForm({ ...form, author_contact: e.target.value })}
                placeholder="e.g. library@school.edu or phone"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Headline / Title *</label>
            <input
              required
              type="text"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g. Found: Silver Watch near Science Block or Annual Science Fair"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          {form.category === 'lost_found' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 bg-[#faf8f3] border border-slate-200 rounded-lg">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Report Type</label>
                <select
                  value={form.lost_found_status}
                  onChange={(e) => setForm({ ...form, lost_found_status: e.target.value as LostFoundStatus })}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                >
                  <option value="lost">Lost Item</option>
                  <option value="found">Found Item</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Item Name</label>
                <input
                  type="text"
                  value={form.lost_found_item}
                  onChange={(e) => setForm({ ...form, lost_found_item: e.target.value })}
                  placeholder="e.g. Casio Calculator"
                  className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Location</label>
                <input
                  type="text"
                  value={form.location_found}
                  onChange={(e) => setForm({ ...form, location_found: e.target.value })}
                  placeholder="e.g. Main Library"
                  className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
            </div>
          )}

          {(form.category === 'event' || form.category === 'club_notice') && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-[#faf8f3] border border-slate-200 rounded-lg">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Event Date (Appears on Calendar)</label>
                <input
                  type="date"
                  value={form.event_date}
                  onChange={(e) => setForm({ ...form, event_date: e.target.value })}
                  className="w-full px-2.5 py-2 text-xs font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Venue / Location</label>
                <input
                  type="text"
                  value={form.event_location}
                  onChange={(e) => setForm({ ...form, event_location: e.target.value })}
                  placeholder="e.g. Main Assembly Hall"
                  className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Details &amp; Instructions *</label>
            <textarea
              required
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Write clear details for students, parents, and campus staff..."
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
              {submitting ? 'Publishing...' : 'Publish Post'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
