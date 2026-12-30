import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Moon,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  EmployeeDoc,
  ShiftDoc,
  ShiftScheduleDoc,
  WEEKOFF_SHIFT_ID,
} from '../../types/workforce';
import { formatUserFriendlyError } from '../../lib/firebase';
import {
  formatWeekRangeLabel,
  getTodayIso,
  getWeekDates,
  makeShiftScheduleDocId,
  resolveEmployeeShiftForDate,
  shiftCrossesMidnight,
  shiftWeekAnchor,
} from '../../lib/workforce';
import {
  assignEmployeeShiftForDay,
  clearEmployeeShiftSchedule,
  deleteShift,
  fillEmployeeWeekShift,
  saveShift,
  subscribeShiftSchedulesByRange,
} from '../../lib/workforceService';
import { EmployeeMascot } from '../EmployeeMascot';

interface AdminShiftsViewProps {
  employees: EmployeeDoc[];
  shifts: ShiftDoc[];
  onToast: (type: 'success' | 'error', message: string) => void;
}

function getShiftCellTone(shiftId: string, shiftName: string, isOverride: boolean): string {
  const nameLower = shiftName.toLowerCase();
  const base =
    shiftId === WEEKOFF_SHIFT_ID || nameLower.includes('weekoff')
      ? 'bg-blue-50 text-blue-800 border-blue-300'
      : nameLower.includes('morning')
        ? 'bg-amber-50 text-amber-900 border-amber-300'
        : nameLower.includes('afternoon')
          ? 'bg-orange-50 text-orange-900 border-orange-300'
          : nameLower.includes('night')
            ? 'bg-indigo-50 text-indigo-900 border-indigo-300'
            : 'bg-sky-50 text-sky-900 border-sky-300';
  return isOverride ? `${base} ring-1 ring-[#FF9900]/60 font-bold` : `${base} opacity-90 border-dashed`;
}

export function AdminShiftsView({ employees, shifts, onToast }: AdminShiftsViewProps) {
  const [subTab, setSubTab] = useState<'roster' | 'definitions'>('roster');

  // Weekly roster state
  const todayIso = getTodayIso();
  const [weekAnchor, setWeekAnchor] = useState(todayIso);
  const [weekSchedules, setWeekSchedules] = useState<Record<string, ShiftScheduleDoc>>({});
  const [loadingRoster, setLoadingRoster] = useState(true);
  const [search, setSearch] = useState('');
  const [busyCell, setBusyCell] = useState<string | null>(null);
  const [busyRow, setBusyRow] = useState<string | null>(null);

  const weekDays = useMemo(() => getWeekDates(weekAnchor), [weekAnchor]);
  const weekStart = weekDays[0]?.date ?? todayIso;
  const weekEnd = weekDays[6]?.date ?? todayIso;
  const weekRangeLabel = formatWeekRangeLabel(weekDays);
  const activeShifts = useMemo(() => shifts.filter((s) => s.active), [shifts]);

  const activeEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees
      .filter((e) => e.status === 'active')
      .filter((e) => {
        if (!q) return true;
        return (
          e.employeeId.toLowerCase().includes(q) ||
          e.name.toLowerCase().includes(q) ||
          e.designation.toLowerCase().includes(q)
        );
      });
  }, [employees, search]);

  useEffect(() => {
    setLoadingRoster(true);
    const unsub = subscribeShiftSchedulesByRange(
      weekStart,
      weekEnd,
      (map) => {
        setWeekSchedules(map);
        setLoadingRoster(false);
      },
      (err) => {
        setLoadingRoster(false);
        onToast('error', formatUserFriendlyError(err));
      },
    );
    return unsub;
  }, [weekStart, weekEnd, onToast]);

  const handleAssignCell = async (emp: EmployeeDoc, date: string, value: string) => {
    const key = makeShiftScheduleDocId(emp.employeeId, date);
    setBusyCell(key);
    try {
      if (value === '__DEFAULT__') {
        if (weekSchedules[key]) {
          await clearEmployeeShiftSchedule(emp.employeeId, date);
          onToast('success', `Reset ${emp.name} (${emp.employeeId}) on ${date} to default shift.`);
        }
        return;
      }
      if (value === WEEKOFF_SHIFT_ID) {
        await assignEmployeeShiftForDay({ employee: emp, date, shift: 'WEEKOFF' });
        onToast('success', `Set ${emp.name} (${emp.employeeId}) to Weekoff on ${date}.`);
        return;
      }
      const targetShift = shifts.find((s) => s.shiftId === value);
      if (!targetShift) {
        onToast('error', 'Selected shift was not found.');
        return;
      }
      await assignEmployeeShiftForDay({ employee: emp, date, shift: targetShift });
      onToast(
        'success',
        `Assigned ${targetShift.name} shift to ${emp.name} (${emp.employeeId}) on ${date}.`,
      );
    } catch (err) {
      onToast('error', formatUserFriendlyError(err));
    } finally {
      setBusyCell(null);
    }
  };

  const handleFillWeek = async (emp: EmployeeDoc, value: string) => {
    if (!value) return;
    setBusyRow(emp.employeeId);
    try {
      if (value === WEEKOFF_SHIFT_ID) {
        await fillEmployeeWeekShift({
          employee: emp,
          dates: weekDays.map((d) => d.date),
          shift: 'WEEKOFF',
        });
        onToast('success', `Set entire week for ${emp.name} to Weekoff.`);
        return;
      }
      const targetShift = shifts.find((s) => s.shiftId === value);
      if (!targetShift) return;
      await fillEmployeeWeekShift({
        employee: emp,
        dates: weekDays.map((d) => d.date),
        shift: targetShift,
      });
      onToast('success', `Filled ${emp.name}'s entire week with ${targetShift.name} shift.`);
    } catch (err) {
      onToast('error', formatUserFriendlyError(err));
    } finally {
      setBusyRow(null);
    }
  };

  // Summary counts per day across all active employees
  const dailyHeadcounts = useMemo(() => {
    return weekDays.map((day) => {
      const counts: Record<string, number> = {};
      let weekoffCount = 0;
      activeEmployees.forEach((emp) => {
        const resolved = resolveEmployeeShiftForDate({
          employee: emp,
          date: day.date,
          schedulesByKey: weekSchedules,
          shifts,
        });
        if (resolved.isWeekoff) {
          weekoffCount += 1;
        } else {
          counts[resolved.shiftName] = (counts[resolved.shiftName] ?? 0) + 1;
        }
      });
      return { date: day.date, counts, weekoffCount };
    });
  }, [weekDays, activeEmployees, weekSchedules, shifts]);

  // Shift Definition Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [isNew, setIsNew] = useState(true);
  const [shiftId, setShiftId] = useState('');
  const [name, setName] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('18:00');
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<ShiftDoc | null>(null);

  const openCreate = () => {
    setIsNew(true);
    setShiftId('SHIFT_');
    setName('');
    setStartTime('09:00');
    setEndTime('18:00');
    setActive(true);
    setModalOpen(true);
  };

  const openEdit = (shift: ShiftDoc) => {
    setIsNew(false);
    setShiftId(shift.shiftId);
    setName(shift.name);
    setStartTime(shift.startTime);
    setEndTime(shift.endTime);
    setActive(shift.active);
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveShift({ shiftId, name, startTime, endTime, active, isNew });
      onToast('success', `${isNew ? 'Created' : 'Updated'} shift ${name}.`);
      setModalOpen(false);
    } catch (err) {
      onToast('error', formatUserFriendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    try {
      await deleteShift(confirmDelete.shiftId);
      onToast('success', `Deleted shift ${confirmDelete.name}.`);
      setConfirmDelete(null);
    } catch (err) {
      onToast('error', formatUserFriendlyError(err));
    }
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation between Weekly Roster and Shift Definitions */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('roster')}
            className={`min-h-[42px] inline-flex items-center gap-2 px-4 rounded-xl text-sm font-bold border transition-colors cursor-pointer ${
              subTab === 'roster'
                ? 'bg-[#232F3E] text-white border-[#232F3E]'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <CalendarDays className="w-4 h-4" />
            Weekly Shift Roster (Day-wise)
          </button>
          <button
            type="button"
            onClick={() => setSubTab('definitions')}
            className={`min-h-[42px] inline-flex items-center gap-2 px-4 rounded-xl text-sm font-bold border transition-colors cursor-pointer ${
              subTab === 'definitions'
                ? 'bg-[#232F3E] text-white border-[#232F3E]'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <Clock className="w-4 h-4" />
            Shift Timings ({shifts.length})
          </button>
        </div>

        {subTab === 'definitions' && (
          <button
            type="button"
            onClick={openCreate}
            className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 bg-[#FF9900] hover:bg-[#e68a00] text-[#131921] text-sm font-bold rounded-xl cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add Shift
          </button>
        )}
      </div>

      {/* WEEKLY SHIFT ROSTER (DAY-BY-DAY) */}
      {subTab === 'roster' && (
        <div className="space-y-4">
          <section className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setWeekAnchor((prev) => shiftWeekAnchor(prev, -1))}
                aria-label="Previous week"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="px-4 py-2 rounded-xl bg-slate-50 border border-slate-200 text-center">
                <p className="text-[10px] uppercase tracking-wider font-semibold text-slate-500">
                  Selected Week (Mon – Sun)
                </p>
                <p className="font-mono text-sm font-bold text-[#131921]">{weekRangeLabel}</p>
              </div>
              <button
                type="button"
                onClick={() => setWeekAnchor((prev) => shiftWeekAnchor(prev, 1))}
                aria-label="Next week"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setWeekAnchor(todayIso)}
                className="min-h-[40px] px-3.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-xs font-bold text-[#9a5700] cursor-pointer"
              >
                This Week
              </button>
            </div>

            <div className="relative w-full lg:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search employee or ID..."
                className="w-full min-h-[40px] pl-9 pr-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
              />
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <p>
                Select a shift directly for any employee &amp; day. Cells with an orange outline are
                <strong> day-wise overrides</strong>; dashed cells use the employee&apos;s default
                shift.
              </p>
              {loadingRoster && <span className="font-semibold text-[#c26d00]">Syncing week...</span>}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] text-left border-collapse">
                <thead>
                  <tr className="bg-[#232F3E] text-white text-[11px] uppercase tracking-wider">
                    <th className="py-3 px-4 font-bold sticky left-0 bg-[#232F3E] z-10 w-52">
                      Employee
                    </th>
                    {weekDays.map((day) => {
                      const isToday = day.date === todayIso;
                      return (
                        <th
                          key={day.date}
                          className={`py-2.5 px-2 text-center font-bold border-l border-white/10 ${
                            isToday ? 'bg-[#FF9900] text-[#131921]' : ''
                          }`}
                        >
                          <div>{day.dayShort}</div>
                          <div className="font-mono text-xs font-extrabold mt-0.5">
                            {day.dayNum} {day.monthShort}
                          </div>
                        </th>
                      );
                    })}
                    <th className="py-3 px-3 font-bold text-center border-l border-white/10 w-32">
                      Fill Week
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {activeEmployees.map((emp) => {
                    const rowBusy = busyRow === emp.employeeId;
                    return (
                      <tr key={emp.employeeId} className="hover:bg-slate-50/80">
                        <td className="py-3 px-4 sticky left-0 bg-white z-10 border-r border-slate-100">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <EmployeeMascot employeeId={emp.employeeId} size="sm" />
                            <div className="min-w-0">
                              <p className="font-bold text-[#131921] truncate">
                                <span className="font-mono text-slate-500 mr-1.5">
                                  {emp.employeeId}
                                </span>
                                {emp.name}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate">
                                Default: {emp.shiftName}
                              </p>
                            </div>
                          </div>
                        </td>
                        {weekDays.map((day) => {
                          const key = makeShiftScheduleDocId(emp.employeeId, day.date);
                          const resolved = resolveEmployeeShiftForDate({
                            employee: emp,
                            date: day.date,
                            schedulesByKey: weekSchedules,
                            shifts,
                          });
                          const cellValue = resolved.isOverride ? resolved.shiftId : '__DEFAULT__';
                          const cellTone = getShiftCellTone(
                            resolved.shiftId,
                            resolved.shiftName,
                            resolved.isOverride,
                          );
                          const isBusy = busyCell === key || rowBusy;
                          const isToday = day.date === todayIso;
                          return (
                            <td
                              key={day.date}
                              className={`p-2 border-l border-slate-100 align-top ${
                                isToday ? 'bg-amber-50/40' : ''
                              }`}
                            >
                              <select
                                aria-label={`Shift for ${emp.name} on ${day.fullLabel}`}
                                disabled={isBusy}
                                value={cellValue}
                                onChange={(e) => void handleAssignCell(emp, day.date, e.target.value)}
                                className={`w-full min-h-[36px] px-1.5 py-1 text-[11px] font-semibold rounded-lg border focus:outline-none focus:ring-2 focus:ring-[#FF9900] cursor-pointer disabled:opacity-50 ${cellTone}`}
                              >
                                <option value="__DEFAULT__">
                                  {emp.shiftName} (Def)
                                </option>
                                {activeShifts.map((s) => (
                                  <option key={s.shiftId} value={s.shiftId}>
                                    {s.name} ({s.startTime})
                                  </option>
                                ))}
                                <option value={WEEKOFF_SHIFT_ID}>Weekoff</option>
                              </select>
                              <p className="text-[10px] font-mono text-slate-500 text-center mt-1 truncate">
                                {resolved.isWeekoff
                                  ? 'Day Off'
                                  : resolved.startTime && resolved.endTime
                                    ? `${resolved.startTime}–${resolved.endTime}`
                                    : resolved.shiftName}
                              </p>
                            </td>
                          );
                        })}
                        <td className="p-2 border-l border-slate-100 align-middle">
                          <select
                            aria-label={`Fill entire week for ${emp.name}`}
                            disabled={rowBusy}
                            value=""
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val) void handleFillWeek(emp, val);
                            }}
                            className="w-full min-h-[36px] px-2 text-[11px] font-semibold rounded-lg border border-slate-300 bg-slate-50 text-slate-700 cursor-pointer disabled:opacity-50"
                          >
                            <option value="">Apply all...</option>
                            {activeShifts.map((s) => (
                              <option key={s.shiftId} value={s.shiftId}>
                                All {s.name}
                              </option>
                            ))}
                            <option value={WEEKOFF_SHIFT_ID}>All Weekoff</option>
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                  {activeEmployees.length === 0 && (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-sm text-slate-500">
                        No active employees found for this filter.
                      </td>
                    </tr>
                  )}
                </tbody>
                {activeEmployees.length > 0 && (
                  <tfoot>
                    <tr className="bg-slate-50 border-t-2 border-slate-200">
                      <td className="py-2.5 px-4 font-bold text-slate-700 sticky left-0 bg-slate-50 z-10 text-[11px] uppercase tracking-wider">
                        Daily Shift Summary
                      </td>
                      {dailyHeadcounts.map((daySum) => (
                        <td
                          key={daySum.date}
                          className="py-2 px-2 border-l border-slate-200 align-top text-[10px] space-y-0.5"
                        >
                          {Object.entries(daySum.counts).map(([sName, count]) => (
                            <div
                              key={sName}
                              className="flex items-center justify-between gap-1 text-slate-700 font-semibold"
                            >
                              <span className="truncate">{sName}</span>
                              <span className="font-mono font-bold text-[#131921]">{count}</span>
                            </div>
                          ))}
                          {daySum.weekoffCount > 0 && (
                            <div className="flex items-center justify-between gap-1 text-blue-700 font-semibold">
                              <span>WO</span>
                              <span className="font-mono font-bold">{daySum.weekoffCount}</span>
                            </div>
                          )}
                        </td>
                      ))}
                      <td className="py-2 px-2 border-l border-slate-200 text-center text-[10px] font-semibold text-slate-500">
                        {activeEmployees.length} staff
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </section>
        </div>
      )}

      {/* SHIFT DEFINITIONS */}
      {subTab === 'definitions' && (
        <>
          {shifts.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
              No shifts found. Create a shift or seed initial TMK6 records from the Dashboard.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {shifts.map((shift) => (
                <div
                  key={shift.shiftId}
                  className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-xs text-slate-500">{shift.shiftId}</p>
                        <h3 className="text-lg font-bold text-[#131921] mt-0.5">{shift.name}</h3>
                      </div>
                      <span
                        className={`text-xs font-semibold px-2.5 py-0.5 rounded-lg border ${
                          shift.active
                            ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                            : 'text-slate-600 bg-slate-100 border-slate-300'
                        }`}
                      >
                        {shift.active ? 'Active' : 'Inactive'}
                      </span>
                    </div>

                    <div className="mt-4 flex items-center gap-2 text-sm font-mono font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                      <Clock className="w-4 h-4 text-[#c26d00]" />
                      <span>
                        {shift.startTime} – {shift.endTime}
                      </span>
                      {shift.crossesMidnight && (
                        <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-sans font-semibold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md">
                          <Moon className="w-3 h-3" />
                          Night
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => openEdit(shift)}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(shift)}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-red-200 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* Add / Edit Shift Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 bg-[#232F3E] text-white flex items-center justify-between">
              <h3 className="text-base font-bold">{isNew ? 'Add Shift' : `Edit ${shiftId}`}</h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Shift ID</label>
                <input
                  type="text"
                  value={shiftId}
                  disabled={!isNew}
                  onChange={(e) => setShiftId(e.target.value.toUpperCase())}
                  placeholder="SHIFT_GENERAL"
                  className="w-full min-h-[44px] px-3 text-sm font-mono border border-slate-300 rounded-xl disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Shift Name</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Morning, Night, General"
                  className="w-full min-h-[44px] px-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Start Time</label>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full min-h-[44px] px-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">End Time</label>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full min-h-[44px] px-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                    required
                  />
                </div>
              </div>
              {shiftCrossesMidnight(startTime, endTime) && (
                <p className="text-xs font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-xl px-3 py-2">
                  This shift crosses midnight and will be flagged as an overnight shift.
                </p>
              )}
              <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="w-4 h-4 accent-[#232F3E]"
                />
                Shift is active for employee assignment
              </label>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[42px] px-4 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[42px] px-5 rounded-xl bg-[#FF9900] hover:bg-[#e68a00] disabled:opacity-60 text-[#131921] text-sm font-bold cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save Shift'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white rounded-2xl w-full max-w-sm p-6 space-y-4 shadow-2xl border border-slate-200">
            <h3 className="text-lg font-bold text-slate-900">Delete Shift?</h3>
            <p className="text-sm text-slate-600">
              Delete <strong>{confirmDelete.name}</strong> ({confirmDelete.shiftId})? Existing
              employees keep their current label until reassigned.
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
                onClick={() => void handleDelete()}
                className="min-h-[40px] px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-bold cursor-pointer"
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
