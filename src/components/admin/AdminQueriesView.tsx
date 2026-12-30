import { CheckCircle2, Clock3, MessageSquare, Phone, Send, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  ADMIN_CONTACT_DISPLAY,
  EmployeeQueryDoc,
  LIMITS,
  QueryStatus,
} from '../../types/workforce';
import { formatUserFriendlyError } from '../../lib/firebase';
import { formatMobile } from '../../lib/workforce';
import { deleteEmployeeQuery, replyToEmployeeQuery } from '../../lib/workforceService';
import { EmployeeMascot } from '../EmployeeMascot';
import { QueryStatusBadge } from '../PortalBadges';

interface AdminQueriesViewProps {
  queries: EmployeeQueryDoc[];
  onToast: (type: 'success' | 'error', message: string) => void;
}

export function AdminQueriesView({ queries, onToast }: AdminQueriesViewProps) {
  const [filter, setFilter] = useState<'all' | QueryStatus>('all');
  const [replies, setReplies] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<EmployeeQueryDoc | null>(null);

  const filtered = useMemo(() => {
    if (filter === 'all') return queries;
    return queries.filter((q) => q.status === filter);
  }, [queries, filter]);

  const counts = useMemo(
    () => ({
      all: queries.length,
      Open: queries.filter((q) => q.status === 'Open').length,
      'In Progress': queries.filter((q) => q.status === 'In Progress').length,
      Resolved: queries.filter((q) => q.status === 'Resolved').length,
    }),
    [queries],
  );

  const handleUpdate = async (item: EmployeeQueryDoc, status: QueryStatus) => {
    setBusyId(item.queryId);
    try {
      await replyToEmployeeQuery({
        queryId: item.queryId,
        employeeId: item.employeeId,
        status,
        adminReply: replies[item.queryId] ?? item.adminReply ?? '',
      });
      onToast(
        'success',
        `Updated query from ${item.employeeName} (${item.employeeId}) to ${status}.`,
      );
    } catch (err) {
      onToast('error', formatUserFriendlyError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    setBusyId(confirmDelete.queryId);
    try {
      await deleteEmployeeQuery(confirmDelete.queryId);
      onToast('success', `Deleted query from ${confirmDelete.employeeName}.`);
      setConfirmDelete(null);
    } catch (err) {
      onToast('error', formatUserFriendlyError(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">Employee Queries &amp; Support Inbox</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Queries submitted from the Employee Portal appear here in real time. Your helpline{' '}
            <strong className="font-mono text-slate-700">{ADMIN_CONTACT_DISPLAY}</strong> is shown
            to staff for urgent issues.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(['all', 'Open', 'In Progress', 'Resolved'] as const).map((tab) => {
            const active = filter === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#232F3E] text-white border-[#232F3E]'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {tab === 'all' ? 'All' : tab} ({counts[tab]})
              </button>
            );
          })}
        </div>
      </section>

      {filtered.length === 0 ? (
        <section className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
          <MessageSquare className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-slate-700">No employee queries in this view</p>
          <p className="text-xs text-slate-500">
            Employees can raise attendance, shift timing, punch, leave, or payroll queries from
            their Help tab.
          </p>
        </section>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const replyVal = replies[item.queryId] ?? item.adminReply ?? '';
            const isBusy = busyId === item.queryId;
            return (
              <article
                key={item.queryId}
                className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <EmployeeMascot employeeId={item.employeeId} size="md" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-base font-bold text-[#131921]">{item.employeeName}</h3>
                        <span className="font-mono text-xs text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
                          {item.employeeId}
                        </span>
                        <span className="text-xs font-semibold text-[#9a5700] bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                          {item.category}
                        </span>
                        <QueryStatusBadge status={item.status} />
                      </div>
                      <p className="text-sm font-bold text-slate-900 mt-1">{item.subject}</p>
                      {item.employeeMobile && (
                        <a
                          href={`tel:${item.employeeMobile}`}
                          className="inline-flex items-center gap-1 text-xs font-mono text-sky-700 hover:underline mt-0.5"
                        >
                          <Phone className="w-3 h-3" />
                          {formatMobile(item.employeeMobile)}
                        </a>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {item.createdAt && (
                      <span className="text-xs text-slate-500">
                        {item.createdAt.toDate().toLocaleString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setConfirmDelete(item)}
                      aria-label={`Delete query from ${item.employeeName}`}
                      className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-sm text-slate-800 whitespace-pre-wrap">
                  {item.message}
                </div>

                <div className="flex flex-col lg:flex-row lg:items-end gap-3">
                  <div className="flex-1">
                    <label
                      htmlFor={`reply-${item.queryId}`}
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Admin Reply (visible to employee)
                    </label>
                    <textarea
                      id={`reply-${item.queryId}`}
                      rows={2}
                      maxLength={LIMITS.queryReplyMax}
                      value={replyVal}
                      onChange={(e) => setReplies({ ...replies, [item.queryId]: e.target.value })}
                      placeholder="Write your reply or action taken..."
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleUpdate(item, 'In Progress')}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold cursor-pointer"
                    >
                      <Clock3 className="w-4 h-4" />
                      In Progress
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleUpdate(item, 'Resolved')}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold cursor-pointer"
                    >
                      {replyVal.trim() ? (
                        <Send className="w-4 h-4" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4" />
                      )}
                      Save &amp; Resolve
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl w-full max-w-sm p-6 space-y-4 shadow-2xl border border-slate-200">
            <h3 className="text-lg font-bold text-slate-900">Delete Query?</h3>
            <p className="text-sm text-slate-600">
              Delete query <strong>&ldquo;{confirmDelete.subject}&rdquo;</strong> from{' '}
              <strong>{confirmDelete.employeeName}</strong>?
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="min-h-[40px] px-4 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === confirmDelete.queryId}
                onClick={() => void handleDelete()}
                className="min-h-[40px] px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-bold cursor-pointer disabled:opacity-50"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
