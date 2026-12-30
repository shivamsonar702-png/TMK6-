import { CalendarOff, CheckCircle2, Clock3, MinusCircle, XCircle } from 'lucide-react';
import { AttendanceStatus } from '../types/attendance';

export type DisplayStatus = AttendanceStatus | 'Not Marked';

export const STATUS_CONFIG: Record<
  DisplayStatus,
  {
    label: string;
    shortLabel: string;
    textClass: string;
    softBgClass: string;
    borderClass: string;
    activeBgClass: string;
    activeRingClass: string;
    icon: typeof CheckCircle2;
  }
> = {
  Present: {
    label: 'Present',
    shortLabel: 'Present',
    textClass: 'text-emerald-700',
    softBgClass: 'bg-emerald-50',
    borderClass: 'border-emerald-200',
    activeBgClass: 'bg-emerald-600 text-white border-emerald-600',
    activeRingClass: 'focus-visible:ring-emerald-500',
    icon: CheckCircle2,
  },
  Absent: {
    label: 'Absent',
    shortLabel: 'Absent',
    textClass: 'text-red-700',
    softBgClass: 'bg-red-50',
    borderClass: 'border-red-200',
    activeBgClass: 'bg-red-600 text-white border-red-600',
    activeRingClass: 'focus-visible:ring-red-500',
    icon: XCircle,
  },
  'Week Off': {
    label: 'Week Off',
    shortLabel: 'Week Off',
    textClass: 'text-blue-700',
    softBgClass: 'bg-blue-50',
    borderClass: 'border-blue-200',
    activeBgClass: 'bg-blue-600 text-white border-blue-600',
    activeRingClass: 'focus-visible:ring-blue-500',
    icon: CalendarOff,
  },
  'Half Day': {
    label: 'Half Day',
    shortLabel: 'Half Day',
    textClass: 'text-orange-700',
    softBgClass: 'bg-orange-50',
    borderClass: 'border-orange-200',
    activeBgClass: 'bg-orange-600 text-white border-orange-600',
    activeRingClass: 'focus-visible:ring-orange-500',
    icon: Clock3,
  },
  'Not Marked': {
    label: 'Not Marked',
    shortLabel: 'Not Marked',
    textClass: 'text-slate-600',
    softBgClass: 'bg-slate-100',
    borderClass: 'border-slate-200',
    activeBgClass: 'bg-slate-700 text-white border-slate-700',
    activeRingClass: 'focus-visible:ring-slate-500',
    icon: MinusCircle,
  },
};

export function StatusText({ status }: { status: DisplayStatus }) {
  const cfg = STATUS_CONFIG[status];
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm font-semibold whitespace-nowrap ${cfg.textClass}`}>
      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span>{cfg.label}</span>
    </span>
  );
}
