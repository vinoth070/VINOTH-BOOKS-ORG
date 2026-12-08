import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useApp } from '../../app/providers/AppProvider';
import { apiRequest } from '../../services/api/client';
import type { SupportConversation, SupportTicketStatus } from '../../types';

interface SupportCounts {
  total: number;
  open: number;
  inProgress: number;
  resolved: number;
  awaitingReply: number;
}

const STATUS_META: Record<
  SupportTicketStatus,
  { label: string; className: string }
> = {
  open: {
    label: 'Open',
    className:
      'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300',
  },
  in_progress: {
    label: 'In Progress',
    className:
      'border-sky-500/40 bg-sky-500/10 text-sky-800 dark:text-sky-300',
  },
  resolved: {
    label: 'Resolved',
    className:
      'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  },
};

export function AdminSupportSection({
  onSupportChanged,
}: {
  onSupportChanged?: () => void;
}) {
  const { notify, supportUpdateTick } = useApp();

  const [conversations, setConversations] = useState<SupportConversation[]>([]);
  const [counts, setCounts] = useState<SupportCounts>({
    total: 0,
    open: 0,
    inProgress: 0,
    resolved: 0,
    awaitingReply: 0,
  });
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<
    'all' | 'awaiting' | 'open' | 'in_progress' | 'resolved'
  >('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [replyText, setReplyText] = useState('');
  const [replyBusy, setReplyBusy] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);

  const loadSupport = useCallback(async () => {
    try {
      const data = await apiRequest<{
        conversations: SupportConversation[];
        counts: SupportCounts;
      }>('/api/admin/support');
      setConversations(data.conversations);
      setCounts(data.counts);
      setSelectedId((prev) => {
        if (prev && data.conversations.some((c) => c.id === prev)) {
          return prev;
        }
        return data.conversations[0]?.id ?? null;
      });
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Unable to load reader support requests.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadSupport();
  }, [loadSupport, supportUpdateTick]);

  const filtered = conversations.filter((conv) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      conv.readerName.toLowerCase().includes(q) ||
      conv.readerEmail.toLowerCase().includes(q) ||
      conv.subject.toLowerCase().includes(q);
    if (!matchesSearch) return false;
    if (filter === 'awaiting') {
      return conv.status !== 'resolved' && conv.lastMessageBy === 'reader';
    }
    if (filter !== 'all' && conv.status !== filter) return false;
    return true;
  });

  const activeConversation =
    conversations.find((c) => c.id === selectedId) || filtered[0] || null;

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConversation || !replyText.trim()) return;
    setReplyBusy(true);
    try {
      const res = await apiRequest<{
        conversation: SupportConversation;
        message: string;
      }>(`/api/admin/support/${activeConversation.id}/reply`, {
        method: 'POST',
        body: { message: replyText.trim() },
      });
      setReplyText('');
      setConversations((prev) =>
        prev
          .map((c) => (c.id === res.conversation.id ? res.conversation : c))
          .sort(
            (a, b) =>
              new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
          )
      );
      notify(res.message, 'success');
      onSupportChanged?.();
      await loadSupport();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Unable to send reply.',
        'error'
      );
    } finally {
      setReplyBusy(false);
    }
  };

  const handleStatusChange = async (nextStatus: SupportTicketStatus) => {
    if (!activeConversation || activeConversation.status === nextStatus) return;
    setStatusBusy(true);
    try {
      const res = await apiRequest<{
        conversation: SupportConversation;
        message: string;
      }>(`/api/admin/support/${activeConversation.id}/status`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      setConversations((prev) =>
        prev.map((c) => (c.id === res.conversation.id ? res.conversation : c))
      );
      notify(res.message, 'success');
      onSupportChanged?.();
      await loadSupport();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Unable to update status.',
        'error'
      );
    } finally {
      setStatusBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-[11px] font-semibold tracking-wider text-[var(--muted)] uppercase">
            Awaiting Reply
          </p>
          <p className="font-mono-tabular mt-1 text-2xl font-semibold text-[var(--accent)]">
            {counts.awaitingReply}
          </p>
        </div>
        <div className="border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-[11px] font-semibold tracking-wider text-[var(--muted)] uppercase">
            Open
          </p>
          <p className="font-mono-tabular mt-1 text-2xl font-semibold text-[var(--text-strong)]">
            {counts.open}
          </p>
        </div>
        <div className="border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-[11px] font-semibold tracking-wider text-[var(--muted)] uppercase">
            In Progress
          </p>
          <p className="font-mono-tabular mt-1 text-2xl font-semibold text-[var(--text-strong)]">
            {counts.inProgress}
          </p>
        </div>
        <div className="border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-[11px] font-semibold tracking-wider text-[var(--muted)] uppercase">
            Resolved
          </p>
          <p className="font-mono-tabular mt-1 text-2xl font-semibold text-emerald-700 dark:text-emerald-300">
            {counts.resolved}
          </p>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative min-w-[220px] max-w-sm flex-1">
          <Search
            size={14}
            className="absolute top-1/2 left-3 -translate-y-1/2 text-[var(--muted)]"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by reader name, email, or subject..."
            className="w-full border border-[var(--border-strong)] bg-[var(--surface)] py-2 pr-3 pl-9 text-xs"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex border border-[var(--border-strong)] bg-[var(--surface)]">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'awaiting', label: 'Awaiting Reply' },
                { id: 'open', label: 'Open' },
                { id: 'in_progress', label: 'In Progress' },
                { id: 'resolved', label: 'Resolved' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={`px-3 py-2 text-[11px] font-semibold uppercase ${
                  filter === opt.id
                    ? 'bg-[var(--text-strong)] text-[var(--surface)]'
                    : 'text-[var(--muted)] hover:text-[var(--text-strong)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void loadSupport()}
            className="inline-flex items-center gap-1.5 border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-[11px] font-semibold uppercase hover:border-[var(--accent)]"
          >
            <RefreshCw size={12} />
            Refresh
          </button>
        </div>
      </div>

      {/* Master-Detail Support Inbox */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Conversation List */}
        <div className="border border-[var(--border)] bg-[var(--surface)] lg:col-span-5">
          <div className="border-b border-[var(--border)] px-5 py-3.5">
            <h2 className="font-editorial text-xl font-semibold text-[var(--text-strong)]">
              Reader Support Inbox ({filtered.length})
            </h2>
          </div>

          {loading ? (
            <div className="p-8 text-center text-xs text-[var(--muted)]">
              Loading reader support requests...
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-8 text-center">
              <MessageSquare size={24} className="mx-auto text-[var(--muted)]" />
              <p className="mt-2 text-sm font-medium text-[var(--text-strong)]">
                No support conversations match this filter
              </p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Messages submitted by readers from Help &amp; Support will appear here.
              </p>
            </div>
          ) : (
            <div className="max-h-[560px] divide-y divide-[var(--border)] overflow-y-auto">
              {filtered.map((conv) => {
                const isSelected = activeConversation?.id === conv.id;
                const needsReply =
                  conv.status !== 'resolved' && conv.lastMessageBy === 'reader';
                const statusInfo = STATUS_META[conv.status];
                const firstMsg = conv.messages[0];
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => setSelectedId(conv.id)}
                    className={`block w-full px-5 py-4 text-left transition-colors ${
                      isSelected
                        ? 'bg-[var(--accent-soft)]'
                        : 'hover:bg-[var(--surface-elevated)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="line-clamp-1 text-sm font-semibold text-[var(--text-strong)]">
                        {conv.subject}
                      </p>
                      <span
                        className={`shrink-0 border px-2 py-0.5 text-[10px] font-semibold uppercase ${statusInfo.className}`}
                      >
                        {statusInfo.label}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-medium text-[var(--text)]">
                      {conv.readerName}{' '}
                      <span className="font-mono-tabular font-normal text-[var(--muted)]">
                        · {conv.readerEmail}
                      </span>
                    </p>
                    {firstMsg && (
                      <p className="mt-1.5 line-clamp-2 text-xs text-[var(--muted)]">
                        {firstMsg.body}
                      </p>
                    )}
                    <div className="mt-2 flex items-center justify-between text-[10px]">
                      <span className="font-mono-tabular text-[var(--muted)]">
                        {new Date(conv.updatedAt).toLocaleString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      {needsReply ? (
                        <span className="bg-[var(--accent)] px-1.5 py-0.5 font-semibold tracking-wider text-[#FFFCF6] uppercase">
                          New / Awaiting Reply
                        </span>
                      ) : (
                        <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                          Replied
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Conversation Detail & Admin Reply */}
        <div className="flex flex-col border border-[var(--border)] bg-[var(--surface)] lg:col-span-7">
          {!activeConversation ? (
            <div className="flex flex-1 flex-col items-center justify-center p-12 text-center text-xs text-[var(--muted)]">
              <MessageSquare size={28} className="mb-2 opacity-60" />
              Select a reader support request on the left to inspect the conversation and reply.
            </div>
          ) : (
            <>
              <div className="border-b border-[var(--border)] px-6 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-editorial text-2xl font-semibold text-[var(--text-strong)]">
                      {activeConversation.subject}
                    </h3>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
                      <span className="inline-flex items-center gap-1 font-semibold text-[var(--text-strong)]">
                        <User size={12} />
                        {activeConversation.readerName}
                      </span>
                      <span className="font-mono-tabular">
                        ({activeConversation.readerEmail})
                      </span>
                      <span>·</span>
                      <span className="font-mono-tabular text-[11px]">
                        Opened{' '}
                        {new Date(activeConversation.createdAt).toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Status Transition Controls */}
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold tracking-wider text-[var(--muted)] uppercase">
                    Status:
                  </span>
                  {(
                    [
                      { id: 'open', label: 'Open' },
                      { id: 'in_progress', label: 'In Progress' },
                      { id: 'resolved', label: 'Resolved' },
                    ] as const
                  ).map((st) => {
                    const isCurrent = activeConversation.status === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        disabled={statusBusy || isCurrent}
                        onClick={() => void handleStatusChange(st.id)}
                        className={`inline-flex items-center gap-1 border px-3 py-1 text-[11px] font-semibold uppercase transition-colors disabled:cursor-default ${
                          isCurrent
                            ? 'border-[var(--text-strong)] bg-[var(--text-strong)] text-[var(--surface)]'
                            : 'border-[var(--border-strong)] bg-[var(--bg)] text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--text-strong)]'
                        }`}
                      >
                        {st.id === 'resolved' && <CheckCircle2 size={11} />}
                        {st.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Message Thread */}
              <div className="max-h-[420px] flex-1 space-y-4 overflow-y-auto p-6">
                {activeConversation.messages.map((msg) => {
                  const isAdmin = msg.senderRole === 'admin';
                  return (
                    <div
                      key={msg.id}
                      className={`border p-4 ${
                        isAdmin
                          ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)]'
                          : 'border-[var(--border)] bg-[var(--bg)]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-strong)]">
                          {isAdmin ? (
                            <>
                              <ShieldCheck size={13} className="text-[var(--accent)]" />
                              {msg.senderName} (Admin Reply)
                            </>
                          ) : (
                            <>
                              <Clock size={12} className="text-[var(--muted)]" />
                              {msg.senderName} (Reader)
                            </>
                          )}
                        </span>
                        <span className="font-mono-tabular text-[10px] text-[var(--muted)]">
                          {new Date(msg.createdAt).toLocaleString('en-IN')}
                        </span>
                      </div>
                      <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[var(--text)]">
                        {msg.body}
                      </p>
                    </div>
                  );
                })}
              </div>

              {/* Admin Reply Composer */}
              <form
                onSubmit={handleSendReply}
                className="border-t border-[var(--border)] bg-[var(--surface-elevated)] p-5"
              >
                <label
                  htmlFor="admin-support-reply"
                  className="mb-1.5 block text-[11px] font-semibold tracking-wider text-[var(--muted)] uppercase"
                >
                  Reply to {activeConversation.readerName}
                </label>
                <textarea
                  id="admin-support-reply"
                  rows={3}
                  required
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Write your reply to this reader. It will appear immediately in their Reader Portal under Help & Support..."
                  className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--text-strong)] focus:border-[var(--accent)] focus:outline-none"
                />
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] text-[var(--muted)]">
                    Replying to an Open ticket automatically updates its status to In Progress.
                  </p>
                  <button
                    type="submit"
                    disabled={replyBusy || !replyText.trim()}
                    className="inline-flex items-center gap-1.5 bg-[var(--accent)] px-5 py-2.5 text-xs font-semibold tracking-wider text-[#FFFCF6] uppercase hover:bg-[var(--accent-hover)] disabled:opacity-50"
                  >
                    <Send size={13} />
                    {replyBusy ? 'Sending Reply...' : 'Send Reply'}
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
