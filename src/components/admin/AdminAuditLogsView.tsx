import { RefreshCw, Shield } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AuditLogDoc } from '../../types/workforce';
import { formatUserFriendlyError } from '../../lib/firebase';
import { fetchAuditLogs } from '../../lib/workforceService';

interface AdminAuditLogsViewProps {
  onToast: (type: 'success' | 'error', message: string) => void;
}

export function AdminAuditLogsView({ onToast }: AdminAuditLogsViewProps) {
  const [logs, setLogs] = useState<AuditLogDoc[]>([]);
  const [actionFilter, setActionFilter] = useState('all');
  const [loading, setLoading] = useState(false);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchAuditLogs();
      setLogs(data);
    } catch (err) {
      onToast('error', formatUserFriendlyError(err));
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const actions = useMemo(
    () => Array.from(new Set(logs.map((l) => l.action))).sort(),
    [logs],
  );

  const filtered = useMemo(() => {
    if (actionFilter === 'all') return logs;
    return logs.filter((l) => l.action === actionFilter);
  }, [logs, actionFilter]);

  return (
    <div className="space-y-5">
      <section className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Shield className="w-5 h-5 text-[#232F3E]" />
          <div>
            <h2 className="text-base font-bold text-slate-900">Immutable Activity Logs</h2>
            <p className="text-xs text-slate-500">
              Append-only audit trail enforced by Firestore security rules (no edits or deletions).
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            aria-label="Filter logs by action"
            className="min-h-[40px] px-3 text-xs sm:text-sm border border-slate-300 rounded-xl bg-white"
          >
            <option value="all">All Actions</option>
            {actions.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void loadLogs()}
            disabled={loading}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-600">
                <th className="py-3 px-4 font-bold">Timestamp</th>
                <th className="py-3 px-4 font-bold">Action</th>
                <th className="py-3 px-4 font-bold">Target</th>
                <th className="py-3 px-4 font-bold">Summary</th>
                <th className="py-3 px-4 font-bold">Admin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.map((log) => (
                <tr key={log.logId} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                    {log.createdAt ? log.createdAt.toDate().toLocaleString('en-IN') : 'Just now'}
                  </td>
                  <td className="py-3 px-4">
                    <span className="font-mono text-[11px] font-semibold bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md text-[#131921]">
                      {log.action}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-700">
                    {log.targetType}:{log.targetId}
                  </td>
                  <td className="py-3 px-4 text-slate-800">{log.summary}</td>
                  <td className="py-3 px-4 text-xs text-slate-600">{log.actorEmail || log.actorUid}</td>
                </tr>
              ))}
              {!loading && filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-sm text-slate-500">
                    No activity logs recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
