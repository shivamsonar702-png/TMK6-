import {
  AttendanceRecord,
  AttendanceStatus,
  DEFAULT_STAFF_ROLE,
  Employee,
  EmployeeFormInput,
  FIELD_LIMITS,
  StaffProfile,
} from '../types/attendance';
import { buildEmployeeUpsertFromProfile, normalizeMobileNumber } from './staffAuth';
import {
  calculateWorkDuration,
  getAutoStatusFromMinutes,
  makeAttendanceDocId,
  normalizeEmployeeId,
} from './time';

const LOCAL_EMPLOYEES_KEY = 'amazontmk6_employees_v1';
const LOCAL_ATTENDANCE_KEY = 'amazontmk6_attendance_v1';

export function loadLocalEmployees(): Employee[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_EMPLOYEES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as Employee[];
  } catch {
    return [];
  }
}

function saveLocalEmployees(rows: Employee[]): void {
  window.localStorage.setItem(LOCAL_EMPLOYEES_KEY, JSON.stringify(rows));
}

export function loadLocalAttendance(): AttendanceRecord[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_ATTENDANCE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AttendanceRecord[]) : [];
  } catch {
    return [];
  }
}

function saveLocalAttendance(rows: AttendanceRecord[]): void {
  window.localStorage.setItem(LOCAL_ATTENDANCE_KEY, JSON.stringify(rows));
}

export function getLocalCounts(): { employees: number; attendance: number } {
  return {
    employees: loadLocalEmployees().length,
    attendance: loadLocalAttendance().length,
  };
}

export function clearLocalWorkspaceData(): void {
  try {
    window.localStorage.removeItem(LOCAL_EMPLOYEES_KEY);
    window.localStorage.removeItem(LOCAL_ATTENDANCE_KEY);
  } catch {
    // Ignore
  }
}

export function getLocalDailyAttendanceMap(date: string): Record<string, AttendanceRecord> {
  const map: Record<string, AttendanceRecord> = {};
  loadLocalAttendance()
    .filter((rec) => rec.date === date)
    .forEach((rec) => {
      map[rec.employeeDocId] = rec;
    });
  return map;
}

export function getLocalDailyAttendanceList(date: string): AttendanceRecord[] {
  return loadLocalAttendance()
    .filter((rec) => rec.date === date)
    .sort((a, b) => a.employeeName.localeCompare(b.employeeName, undefined, { sensitivity: 'base' }));
}

export function getLocalMonthlyAttendanceList(month: string): AttendanceRecord[] {
  return loadLocalAttendance()
    .filter((rec) => rec.month === month)
    .sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return a.employeeName.localeCompare(b.employeeName, undefined, { sensitivity: 'base' });
    });
}

export function addLocalEmployee(input: EmployeeFormInput, actor: string): Employee[] {
  const employeeId = normalizeEmployeeId(input.employeeId);
  const rows = loadLocalEmployees();
  if (rows.some((e) => e.employeeId === employeeId)) {
    throw new Error(`Employee ID "${employeeId}" already exists.`);
  }
  const phone = input.phone.trim() ? normalizeMobileNumber(input.phone) : '';
  const employee: Employee = {
    employeeId,
    name: input.name.trim(),
    role: input.role || DEFAULT_STAFF_ROLE,
    phone,
    department: input.department.trim(),
    shift: input.shift.trim(),
    createdBy: actor,
    updatedBy: actor,
    createdAt: null,
    updatedAt: null,
  };
  const next = [...rows, employee];
  saveLocalEmployees(next);
  return loadLocalEmployees();
}

export function updateLocalEmployee(
  employeeId: string,
  updates: Pick<EmployeeFormInput, 'name' | 'role' | 'phone' | 'department' | 'shift'>,
  actor: string,
): Employee[] {
  const rows = loadLocalEmployees();
  const idx = rows.findIndex((e) => e.employeeId === employeeId);
  if (idx === -1) {
    throw new Error('Employee not found.');
  }
  const phone = updates.phone.trim() ? normalizeMobileNumber(updates.phone) : '';
  rows[idx] = {
    ...rows[idx],
    name: updates.name.trim(),
    role: updates.role || DEFAULT_STAFF_ROLE,
    phone,
    department: updates.department.trim(),
    shift: updates.shift.trim(),
    updatedBy: actor,
  };
  saveLocalEmployees(rows);
  return loadLocalEmployees();
}

export function upsertLocalEmployeeFromProfile(
  profile: StaffProfile,
  actor: string,
  previousMobile?: string,
): { action: 'create' | 'update' | 'noop'; employeeId: string; employees: Employee[] } {
  const existing = loadLocalEmployees();
  const plan = buildEmployeeUpsertFromProfile(profile, existing, previousMobile);

  if (plan.mode === 'noop') {
    return { action: 'noop', employeeId: plan.employeeId, employees: existing };
  }

  if (plan.mode === 'create') {
    const next = addLocalEmployee(plan.input, actor);
    return { action: 'create', employeeId: plan.employeeId, employees: next };
  }

  const next = updateLocalEmployee(
    plan.employeeId,
    {
      name: plan.input.name,
      role: plan.input.role,
      phone: plan.input.phone,
      department: plan.input.department,
      shift: plan.input.shift,
    },
    actor,
  );
  return { action: 'update', employeeId: plan.employeeId, employees: next };
}

export function deleteLocalEmployee(
  employeeId: string,
  alsoDeleteAttendance: boolean,
): Employee[] {
  const rows = loadLocalEmployees().filter((e) => e.employeeId !== employeeId);
  saveLocalEmployees(rows);
  if (alsoDeleteAttendance) {
    const att = loadLocalAttendance().filter((r) => r.employeeDocId !== employeeId);
    saveLocalAttendance(att);
  }
  return loadLocalEmployees();
}

export function saveLocalAttendanceRecord(params: {
  employee: Employee;
  date: string;
  status: AttendanceStatus;
  inTime: string;
  outTime: string;
  actor: string;
  allowManualOverride?: boolean;
}): { savedStatus: AttendanceStatus; autoApplied: boolean; records: Record<string, AttendanceRecord> } {
  const { employee, date, status, actor, allowManualOverride = false } = params;
  if (!FIELD_LIMITS.datePattern.test(date)) {
    throw new Error('Invalid date format. Expected YYYY-MM-DD.');
  }

  const isWeekOff = status === 'Week Off';
  const cleanInTime = isWeekOff ? '' : params.inTime.trim();
  const cleanOutTime = isWeekOff ? '' : params.outTime.trim();

  if (!FIELD_LIMITS.timePattern.test(cleanInTime) || !FIELD_LIMITS.timePattern.test(cleanOutTime)) {
    throw new Error('Times must use 24-hour HH:MM format.');
  }
  if (!cleanInTime && cleanOutTime) {
    throw new Error('Please enter In Time before recording Out Time.');
  }

  const { minutes } = isWeekOff
    ? { minutes: 0 }
    : calculateWorkDuration(cleanInTime, cleanOutTime);

  const autoStatus = !isWeekOff ? getAutoStatusFromMinutes(minutes) : null;
  const effectiveStatus: AttendanceStatus =
    !isWeekOff && autoStatus && !allowManualOverride ? autoStatus : status;
  const autoApplied = Boolean(
    !isWeekOff && autoStatus && !allowManualOverride && autoStatus !== status,
  );

  const finalInTime =
    effectiveStatus === 'Week Off' || (!cleanInTime && !cleanOutTime) ? '' : cleanInTime;
  const finalOutTime =
    effectiveStatus === 'Week Off' || (!cleanInTime && !cleanOutTime) ? '' : cleanOutTime;
  const finalMinutes = finalInTime && finalOutTime ? minutes : 0;

  const attendanceId = makeAttendanceDocId(employee.employeeId, date);
  const record: AttendanceRecord = {
    id: attendanceId,
    employeeDocId: employee.employeeId,
    employeeId: employee.employeeId,
    employeeName: employee.name,
    role: employee.role ?? DEFAULT_STAFF_ROLE,
    department: employee.department,
    shift: employee.shift,
    date,
    month: date.slice(0, 7),
    status: effectiveStatus,
    inTime: finalInTime,
    outTime: finalOutTime,
    totalMinutes: finalMinutes,
    updatedBy: actor,
    createdAt: null,
    updatedAt: null,
  };

  const all = loadLocalAttendance().filter((r) => r.id !== attendanceId);
  all.push(record);
  saveLocalAttendance(all);

  return {
    savedStatus: effectiveStatus,
    autoApplied,
    records: getLocalDailyAttendanceMap(date),
  };
}

export function deleteLocalAttendanceRecord(
  employeeDocId: string,
  date: string,
): Record<string, AttendanceRecord> {
  const attendanceId = makeAttendanceDocId(employeeDocId, date);
  const next = loadLocalAttendance().filter((r) => r.id !== attendanceId);
  saveLocalAttendance(next);
  return getLocalDailyAttendanceMap(date);
}
