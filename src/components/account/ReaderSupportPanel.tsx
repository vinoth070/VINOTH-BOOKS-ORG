import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  LifeBuoy,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../../app/providers/AppProvider';
import { apiRequest } from '../../services/api/client';
import type { SupportConversation, SupportTicketStatus } from '../../types';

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

export function ReaderSupportPanel() {
  const { notify, supportUpdateTick } = useApp();

  const [conversations, setConversations] = useState<SupportConversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // New conversation form
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmationText, setConfirmationText] = useState<string | null>(null);

  // Follow-up reply form
  const [replyText, setReplyText] = useState('');
  const [replySending, setReplySending] = useState(false);

  const loadConversations = useCallback(async () => {
    try {
      const data = await apiRequest<{ conversations: SupportConversation[] }>(
        '/api/customer/support'
      );
      setConversations(data.conversations);
      setSelectedId((prev) => {
        if (prev && data.conversations.some((c) => c.id === prev)) {
          return prev;
        }
        return data.conversations[0]?.id ?? null;
      });
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Unable to load support messages.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations, supportUpdateTick]);

  const handleCreateConversation = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedSubject = subject.trim();
    const trimmedMessage = message.trim();
    if (trimmedSubject.length < 3 || trimmedMessage.length < 5) {
      notify(
        'Please enter a subject (3+ characters) and a message (5+ characters).',
        'error'
      );
      return;
    }

    setSubmitting(true);
    setConfirmationText(null);
    try {
      const res = await apiRequest<{
        conversation: SupportConversation;
        message: string;
      }>('/api/customer/support', {
        method: 'POST',
        body: { subject: trimmedSubject, message: trimmedMessage },
      });
      setSubject('');
      setMessage('');
      setConfirmationText(res.message);
      setConversations((prev) => [
        res.conversation,
        ...prev.filter((c) => c.id !== res.conversation.id),
      ]);
      setSelectedId(res.conversation.id);
      notify('Support message sent.', 'success');
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Could not send support message.',
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !replyText.trim()) return;
    setReplySending(true);
    try {
      const res = await apiRequest<{
        conversation: SupportConversation;
        message: string;
      }>(`/api/customer/support/${selectedId}/messages`, {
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
      notify('Follow-up message sent.', 'success');
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Unable to send follow-up message.',
        'error'
      );
    } finally {
      setReplySending(false);
    }
  };

  const activeConversation =
    conversations.find((c) => c.id === selectedId) || null;

  return (
    <div className="space-y-8">
      {/* New Support Request Form */}
      <section className="border border-[var(--border-strong)] bg-[var(--surface)] p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border)] pb-4">
          <div className="flex items-start gap-3">
            <LifeBuoy size={22} className="mt-0.5 shrink-0 text-[var(--accent)]" />
            <div>
              <p className="font-mono-tabular text-[11px] font-semibold tracking-[0.16em] text-[var(--accent)] uppercase">
                Reader Help &amp; Support
              </p>
              <h2 className="font-editorial mt-0.5 text-2xl font-semibold text-[var(--text-strong)]">
                Contact VINOTH BOOKS Editorial Support
              </h2>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Ask about your digital library, orders, Book Creator Membership, or account
                assistance. Replies from our team appear directly in your conversation history below.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadConversations()}
            className="inline-flex items-center gap-1.5 border border-[var(--border-strong)] px-3 py-1.5 text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase hover:border-[var(--accent)]"
          >
            <RefreshCw size={12} />
            Refresh
          </button>
        </div>

        <form onSubmit={handleCreateConversation} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="support-subject"
              className="mb-1.5 block text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase"
            >
              Subject *
            </label>
            <input
              id="support-subject"
              type="text"
              required
              minLength={3}
              maxLength={160}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g., Question about my digital edition or creator application"
              className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--text-strong)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="support-message"
              className="mb-1.5 block text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase"
            >
              Message / Description *
            </label>
            <textarea
              id="support-message"
              required
              minLength={5}
              maxLength={4000}
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Describe how we can help you..."
              className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--text-strong)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          {confirmationText && (
            <div className="flex items-center gap-2 border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 size={15} className="shrink-0" />
              <span>{confirmationText}</span>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 bg-[var(--accent)] px-6 py-2.5 text-xs font-semibold tracking-wider text-[#FFFCF6] uppercase hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              <Send size={13} />
              {submitting ? 'Sending...' : 'Send Message'}
            </button>
          </div>
        </form>
      </section>

      {/* Previous Support Conversations & Thread */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Conversation List */}
        <div className="border border-[var(--border)] bg-[var(--surface)] lg:col-span-5">
          <div className="border-b border-[var(--border)] px-5 py-4">
            <h3 className="font-editorial text-xl font-semibold text-[var(--text-strong)]">
              Your Support Conversations ({conversations.length})
            </h3>
            <p className="mt-0.5 text-xs text-[var(--muted)]">
              Private to your reader account.
            </p>
          </div>

          {loading ? (
            <div className="p-8 text-center text-xs text-[var(--muted)]">
              Loading your conversations...
            </div>
          ) : conversations.length === 0 ? (
            <div className="p-8 text-center">
              <MessageSquare size={24} className="mx-auto text-[var(--muted)]" />
              <p className="mt-2 text-sm font-medium text-[var(--text-strong)]">
                No support messages yet
              </p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Use the form above whenever you need help from our team.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {conversations.map((conv) => {
                const isSelected = conv.id === activeConversation?.id;
                const meta = STATUS_META[conv.status];
                const lastMsg = conv.messages[conv.messages.length - 1];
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
                        className={`shrink-0 border px-2 py-0.5 text-[10px] font-semibold uppercase ${meta.className}`}
                      >
                        {meta.label}
                      </span>
                    </div>
                    {lastMsg && (
                      <p className="mt-1.5 line-clamp-2 text-xs text-[var(--muted)]">
                        {lastMsg.senderRole === 'admin' ? 'Admin: ' : 'You: '}
                        {lastMsg.body}
                      </p>
                    )}
                    <div className="mt-2 flex items-center justify-between text-[10px] text-[var(--muted)]">
                      <span className="font-mono-tabular">
                        {new Date(conv.updatedAt).toLocaleString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      {conv.lastMessageBy === 'admin' && (
                        <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                          Admin replied
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Selected Conversation Thread */}
        <div className="flex flex-col border border-[var(--border)] bg-[var(--surface)] lg:col-span-7">
          {!activeConversation ? (
            <div className="flex flex-1 flex-col items-center justify-center p-10 text-center text-xs text-[var(--muted)]">
              <MessageSquare size={26} className="mb-2 opacity-60" />
              Select a support conversation to view messages and admin replies.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] px-6 py-4">
                <div>
                  <h3 className="font-editorial text-xl font-semibold text-[var(--text-strong)]">
                    {activeConversation.subject}
                  </h3>
                  <p className="font-mono-tabular mt-0.5 text-[11px] text-[var(--muted)]">
                    Opened{' '}
                    {new Date(activeConversation.createdAt).toLocaleString('en-IN')} ·{' '}
                    {activeConversation.messages.length}{' '}
                    {activeConversation.messages.length === 1 ? 'message' : 'messages'}
                  </p>
                </div>
                <span
                  className={`border px-2.5 py-1 text-[11px] font-semibold uppercase ${
                    STATUS_META[activeConversation.status].className
                  }`}
                >
                  {STATUS_META[activeConversation.status].label}
                </span>
              </div>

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
                              {msg.senderName} · VINOTH BOOKS Support
                            </>
                          ) : (
                            <>
                              <Clock size={12} className="text-[var(--muted)]" />
                              You ({msg.senderName})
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

              <form
                onSubmit={handleSendFollowUp}
                className="border-t border-[var(--border)] bg-[var(--surface-elevated)] p-4"
              >
                <label className="mb-1.5 block text-[11px] font-semibold tracking-wider text-[var(--muted)] uppercase">
                  Send a Follow-Up Message
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <textarea
                    rows={2}
                    required
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder={
                      activeConversation.status === 'resolved'
                        ? 'Sending a follow-up will reopen this conversation...'
                        : 'Type your reply to our support team...'
                    }
                    className="flex-1 border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text-strong)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={replySending || !replyText.trim()}
                    className="inline-flex items-center justify-center gap-1.5 bg-[var(--accent)] px-5 py-2.5 text-xs font-semibold tracking-wider text-[#FFFCF6] uppercase hover:bg-[var(--accent-hover)] disabled:opacity-50"
                  >
                    <Send size={13} />
                    {replySending ? 'Sending...' : 'Reply'}
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
