import { CheckCircle2, Clock3, Minus, XCircle } from 'lucide-react';
import { AccountStatus, LeaveStatus, PortalAttendanceStatus, QueryStatus } from '../types/workforce';

export type DisplayAttendanceStatus = PortalAttendanceStatus | 'Not Marked' | 'Punched In';

export function AttendanceStatusBadge({ status }: { status: DisplayAttendanceStatus }) {
  if (status === 'Present') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
        Present
      </span>
    );
  }
  if (status === 'Half Day') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-300 px-2.5 py-1 rounded-lg whitespace-nowrap">
        <Clock3 className="w-3.5 h-3.5" aria-hidden="true" />
        Half Day
      </span>
    );
  }
  if (status === 'Punched In') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-800 bg-sky-50 border border-sky-300 px-2.5 py-1 rounded-lg whitespace-nowrap">
        <Clock3 className="w-3.5 h-3.5" aria-hidden="true" />
        Punched In
      </span>
    );
  }
  if (status === 'Absent') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 px-2.5 py-1 rounded-lg whitespace-nowrap">
        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
        Absent
      </span>
    );
  }
  if (status === 'Weekoff') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-lg whitespace-nowrap">
        <Clock3 className="w-3.5 h-3.5" aria-hidden="true" />
        Weekoff
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-lg whitespace-nowrap">
      <Minus className="w-3.5 h-3.5" aria-hidden="true" />
      Not Marked
    </span>
  );
}

export function LeaveStatusBadge({ status }: { status: LeaveStatus }) {
  const styles =
    status === 'Approved'
      ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
      : status === 'Rejected'
        ? 'text-red-700 bg-red-50 border-red-200'
        : 'text-amber-800 bg-amber-50 border-amber-200';
  return (
    <span className={`inline-flex items-center text-xs font-semibold border px-2.5 py-1 rounded-lg whitespace-nowrap ${styles}`}>
      {status}
    </span>
  );
}

export function QueryStatusBadge({ status }: { status: QueryStatus }) {
  const styles =
    status === 'Resolved'
      ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
      : status === 'In Progress'
        ? 'text-sky-800 bg-sky-50 border-sky-200'
        : 'text-amber-800 bg-amber-50 border-amber-200';
  return (
    <span className={`inline-flex items-center text-xs font-semibold border px-2.5 py-1 rounded-lg whitespace-nowrap ${styles}`}>
      {status}
    </span>
  );
}

export function AccountStatusBadge({ status }: { status: AccountStatus }) {
  return status === 'active' ? (
    <span className="inline-flex items-center text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-lg whitespace-nowrap">
      Active
    </span>
  ) : (
    <span className="inline-flex items-center text-xs font-semibold text-slate-600 bg-slate-100 border border-slate-300 px-2.5 py-0.5 rounded-lg whitespace-nowrap">
      Inactive
    </span>
  );
}
