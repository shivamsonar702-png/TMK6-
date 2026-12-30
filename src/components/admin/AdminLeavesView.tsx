import { CheckCircle2, ClipboardList, XCircle } from 'lucide-react';
import { useMemo, useState } from 'react';
import { LeaveRequestDoc, LeaveStatus } from '../../types/workforce';
import { formatUserFriendlyError } from '../../lib/firebase';
import { reviewLeaveRequest } from '../../lib/workforceService';
import { LeaveStatusBadge } from '../PortalBadges';

interface AdminLeavesViewProps {
  requests: LeaveRequestDoc[];
  onToast: (type: 'success' | 'error', message: string) => void;
}

export function AdminLeavesView({ requests, onToast }: AdminLeavesViewProps) {
  const [filter, setFilter] = useState<'all' | LeaveStatus>('all');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    if (filter === 'all') return requests;
    return requests.filter((r) => r.status === filter);
  }, [requests, filter]);

  const counts = useMemo(
    () => ({
      all: requests.length,
      Pending: requests.filter((r) => r.status === 'Pending').length,
      Approved: requests.filter((r) => r.status === 'Approved').length,
      Rejected: requests.filter((r) => r.status === 'Rejected').length,
    }),
    [requests],
  );

  const handleDecision = async (req: LeaveRequestDoc, status: 'Approved' | 'Rejected') => {
    setBusyId(req.requestId);
    try {
      await reviewLeaveRequest({
        requestId: req.requestId,
        employeeId: req.employeeId,
        status,
        adminNote: notes[req.requestId] ?? req.adminNote ?? '',
      });
      onToast('success', `${status} leave request for ${req.employeeName} (${req.employeeId}).`);
    } catch (err) {
      onToast('error', formatUserFriendlyError(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <section className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center gap-2">
        {(['all', 'Pending', 'Approved', 'Rejected'] as const).map((tab) => {
          const active = filter === tab;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`min-h-[40px] px-3.5 rounded-xl text-xs sm:text-sm font-semibold border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#232F3E] text-white border-[#232F3E]'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {tab === 'all' ? 'All Requests' : tab} ({counts[tab]})
            </button>
          );
        })}
      </section>

      {filtered.length === 0 ? (
        <section className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
          <ClipboardList className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-slate-700">No leave requests in this view</p>
          <p className="text-xs text-slate-500">
            Requests submitted by employees from their portal will appear here immediately.
          </p>
        </section>
      ) : (
        <div className="space-y-3">
          {filtered.map((req) => {
            const noteVal = notes[req.requestId] ?? req.adminNote ?? '';
            const isBusy = busyId === req.requestId;
            return (
              <article
                key={req.requestId}
                className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-bold text-[#131921]">{req.employeeName}</h3>
                      <span className="font-mono text-xs text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
                        {req.employeeId}
                      </span>
                      <LeaveStatusBadge status={req.status} />
                    </div>
                    <p className="text-sm font-medium text-slate-700 mt-1">
                      Leave Period:{' '}
                      <span className="font-mono font-semibold">{req.startDate}</span> to{' '}
                      <span className="font-mono font-semibold">{req.endDate}</span>
                    </p>
                  </div>
                  {req.createdAt && (
                    <span className="text-xs text-slate-500">
                      Submitted {req.createdAt.toDate().toLocaleDateString('en-IN')}
                    </span>
                  )}
                </div>

                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-sm text-slate-800">
                  <p className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold mb-1">
                    Employee Reason
                  </p>
                  {req.reason}
                </div>

                <div className="flex flex-col md:flex-row md:items-end gap-3">
                  <div className="flex-1">
                    <label
                      htmlFor={`note-${req.requestId}`}
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Admin Note
                    </label>
                    <input
                      id={`note-${req.requestId}`}
                      type="text"
                      value={noteVal}
                      onChange={(e) => setNotes({ ...notes, [req.requestId]: e.target.value })}
                      placeholder="Optional note visible to the employee..."
                      className="w-full min-h-[42px] px-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                    />
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDecision(req, 'Approved')}
                      className="min-h-[42px] inline-flex items-center gap-1.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-bold cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDecision(req, 'Rejected')}
                      className="min-h-[42px] inline-flex items-center gap-1.5 px-4 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-sm font-bold cursor-pointer"
                    >
                      <XCircle className="w-4 h-4" />
                      Reject
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
