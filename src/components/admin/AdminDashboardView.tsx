import {
  ArrowRight,
  CalendarCheck2,
  CheckCircle2,
  Clock3,
  Database,
  MinusCircle,
  TrendingUp,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import {
  AdminDashboardCounts,
  AdminNavTab,
  EmployeeDoc,
  LeaveRequestDoc,
  ShiftDoc,
} from '../../types/workforce';
import { getDayAndMonthLabels } from '../../lib/workforce';

interface AdminDashboardViewProps {
  todayDate: string;
  counts: AdminDashboardCounts;
  employees: EmployeeDoc[];
  shifts: ShiftDoc[];
  pendingLeaves: LeaveRequestDoc[];
  seeding: boolean;
  onSeedInitialData: () => Promise<void>;
  onNavigate: (tab: AdminNavTab) => void;
}

export function AdminDashboardView({
  todayDate,
  counts,
  employees,
  shifts,
  pendingLeaves,
  seeding,
  onSeedInitialData,
  onNavigate,
}: AdminDashboardViewProps) {
  const dateInfo = getDayAndMonthLabels(todayDate);
  const markedToday = counts.present + counts.absent + counts.weekoff;
  const markProgress =
    counts.activeEmployees > 0 ? Math.round((markedToday / counts.activeEmployees) * 100) : 0;
  const needsSeed = employees.length === 0 && shifts.length === 0;

  const shiftBreakdown = shifts
    .filter((s) => s.active)
    .map((s) => ({
      ...s,
      count: employees.filter((e) => e.status === 'active' && e.shiftId === s.shiftId).length,
    }));

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <section className="bg-[#232F3E] text-white rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#FF9900]">
            {dateInfo.dayName} · {dateInfo.monthName}
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight mt-1">
            Daily Operations Overview
          </h2>
          <p className="text-sm text-slate-300 mt-1">
            Real-time headcount, attendance completion, and leave queue for TMK6.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('attendance')}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 bg-[#FF9900] hover:bg-[#e68a00] text-[#131921] text-sm font-bold rounded-xl transition-colors cursor-pointer"
          >
            <CalendarCheck2 className="w-4 h-4" />
            Mark Attendance
          </button>
          <button
            type="button"
            onClick={() => onNavigate('employees')}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 bg-white/10 hover:bg-white/20 text-white text-sm font-semibold rounded-xl border border-white/15 transition-colors cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            Add Employee
          </button>
        </div>
      </section>

      {/* Explicit 1-click Seed Banner when DB is empty */}
      {needsSeed && (
        <section className="bg-amber-50 border border-amber-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 rounded-xl bg-[#FF9900]/20 text-[#9a5700] flex items-center justify-center shrink-0">
              <Database className="w-5 h-5" />
            </span>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Initialize TMK6 Shifts &amp; Starter Roster
              </h3>
              <p className="text-sm text-slate-700 mt-0.5">
                Your database has no shifts or employees yet. Click to seed 4 shifts (Morning, Day,
                Afternoon, Night) and initial records: 01 Shivam Sonar, 02 Suhel F., and
                03 Aditya Sharma.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void onSeedInitialData()}
            disabled={seeding}
            className="min-h-[46px] px-5 bg-[#232F3E] hover:bg-[#131921] disabled:opacity-60 text-white text-sm font-bold rounded-xl shrink-0 cursor-pointer"
          >
            {seeding ? 'Seeding...' : 'Seed Initial TMK6 Records'}
          </button>
        </section>
      )}

      {/* 6 KPI Cards */}
      <section className="grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4" aria-label="Attendance KPIs">
        <KpiCard
          label="Total Employees"
          value={counts.totalEmployees}
          sub={`${counts.activeEmployees} active`}
          icon={Users}
          tone="slate"
        />
        <KpiCard
          label="Present Today"
          value={counts.present}
          sub={dateInfo.full}
          icon={CheckCircle2}
          tone="emerald"
        />
        <KpiCard
          label="Absent Today"
          value={counts.absent}
          sub="Marked absent"
          icon={XCircle}
          tone="red"
        />
        <KpiCard
          label="Weekoff Today"
          value={counts.weekoff}
          sub="Scheduled off"
          icon={Clock3}
          tone="blue"
        />
        <KpiCard
          label="Not Marked"
          value={counts.notMarked}
          sub="Active pending"
          icon={MinusCircle}
          tone="amber"
        />
        <KpiCard
          label="Monthly Attendance %"
          value={`${counts.monthlyAttendancePct}%`}
          sub={dateInfo.monthName}
          icon={TrendingUp}
          tone="orange"
        />
      </section>

      {/* Progress & Secondary Widgets */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
        <section className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900">Today&apos;s Marking Completion</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {markedToday} of {counts.activeEmployees} active employees marked for {todayDate}
              </p>
            </div>
            <span className="font-mono text-lg font-semibold text-[#131921] tabular-nums">
              {markProgress}%
            </span>
          </div>
          <div className="w-full h-3.5 rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-600 transition-all duration-300"
              style={{ width: `${markProgress}%` }}
            />
          </div>

          <div className="pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-sm font-bold text-slate-800">Active Headcount by Shift</h4>
              <button
                type="button"
                onClick={() => onNavigate('shifts')}
                className="text-xs font-semibold text-[#c26d00] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                Manage shifts <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            {shiftBreakdown.length === 0 ? (
              <p className="text-sm text-slate-500">No active shifts configured yet.</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {shiftBreakdown.map((shift) => (
                  <div
                    key={shift.shiftId}
                    className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-3"
                  >
                    <p className="text-xs font-semibold text-slate-600 truncate">{shift.name}</p>
                    <p className="font-display text-2xl font-bold text-[#131921] tabular-nums mt-0.5">
                      {shift.count}
                    </p>
                    <p className="font-mono text-[11px] text-slate-500">
                      {shift.startTime}–{shift.endTime}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-base font-bold text-slate-900">Pending Leaves</h3>
              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 tabular-nums">
                {pendingLeaves.length}
              </span>
            </div>
            {pendingLeaves.length === 0 ? (
              <p className="text-sm text-slate-500 py-4">
                No pending leave requests right now.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {pendingLeaves.slice(0, 4).map((leave) => (
                  <li
                    key={leave.requestId}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                  >
                    <div className="flex items-center justify-between font-semibold text-slate-900">
                      <span className="truncate">{leave.employeeName}</span>
                      <span className="font-mono text-[11px] text-slate-500">{leave.employeeId}</span>
                    </div>
                    <p className="text-slate-600 mt-0.5">
                      {leave.startDate} to {leave.endDate}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('leaves')}
            className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-sm font-semibold text-slate-800 cursor-pointer"
          >
            Review Leave Queue <ArrowRight className="w-4 h-4" />
          </button>
        </section>
      </div>
    </div>
  );
}

function KpiCard({
  label,
  value,
  sub,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string | number;
  sub: string;
  icon: typeof Users;
  tone: 'slate' | 'emerald' | 'red' | 'blue' | 'amber' | 'orange';
}) {
  const toneClasses = {
    slate: 'bg-slate-100 text-slate-700',
    emerald: 'bg-emerald-50 text-emerald-700',
    red: 'bg-red-50 text-red-700',
    blue: 'bg-blue-50 text-blue-700',
    amber: 'bg-amber-50 text-amber-700',
    orange: 'bg-[#FF9900]/15 text-[#9a5700]',
  }[tone];

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs sm:text-sm font-semibold text-slate-600 leading-tight">{label}</p>
        <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${toneClasses}`}>
          <Icon className="w-4 h-4" aria-hidden="true" />
        </span>
      </div>
      <p className="font-display text-3xl sm:text-4xl font-extrabold text-[#131921] tabular-nums mt-2 leading-none">
        {value}
      </p>
      <p className="text-[11px] sm:text-xs text-slate-500 mt-1.5 truncate">{sub}</p>
    </div>
  );
}
