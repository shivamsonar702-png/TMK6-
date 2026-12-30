import {
  AttendanceDoc,
  EmployeeDoc,
  LIMITS,
  PortalAttendanceStatus,
  QUERY_CATEGORIES,
  QueryCategory,
  ShiftDoc,
  ShiftScheduleDoc,
  WEEKOFF_SHIFT_ID,
} from '../types/workforce';

export const DEFAULT_SHIFTS_SEED: Array<Omit<ShiftDoc, 'createdBy' | 'createdAt' | 'updatedAt'>> = [
  { shiftId: 'SHIFT_MORNING', name: 'Morning', startTime: '06:00', endTime: '14:00', crossesMidnight: false, active: true },
  { shiftId: 'SHIFT_DAY', name: 'Day', startTime: '09:00', endTime: '18:00', crossesMidnight: false, active: true },
  { shiftId: 'SHIFT_AFTERNOON', name: 'Afternoon', startTime: '14:00', endTime: '22:00', crossesMidnight: false, active: true },
  { shiftId: 'SHIFT_NIGHT', name: 'Night', startTime: '22:00', endTime: '06:00', crossesMidnight: true, active: true },
];

export const INITIAL_EMPLOYEES_SEED: Array<{
  employeeId: string;
  name: string;
  designation: string;
  shiftId: string;
  shiftName: string;
  mobile: string;
  email: string;
}> = [
  {
    employeeId: '01',
    name: 'Shivam Sonar',
    designation: 'Sr. Shift Incharge',
    shiftId: 'SHIFT_DAY',
    shiftName: 'Day',
    mobile: '',
    email: 'shivamsonar.702@gmail.com',
  },
  {
    employeeId: '02',
    name: 'Suhel F.',
    designation: 'Shift Incharge',
    shiftId: 'SHIFT_DAY',
    shiftName: 'Day',
    mobile: '',
    email: '',
  },
  {
    employeeId: '03',
    name: 'Aditya Sharma',
    designation: 'Shift Incharge',
    shiftId: 'SHIFT_NIGHT',
    shiftName: 'Night',
    mobile: '',
    email: '',
  },
];

export function formatSeriesEmployeeCode(num: number): string {
  return String(Math.max(1, num)).padStart(2, '0');
}

/**
 * Generates the next automatic Employee Code series: 01, 02, 03, ...
 * Ignores legacy non-numeric IDs (like TMK6-9315 or EMP001) so the series
 * cleanly starts from 01 and continues sequentially.
 */
export function generateNextEmployeeId(existingIds: string[]): string {
  let maxNum = 0;
  for (const id of existingIds) {
    const trimmed = id.trim();
    if (/^\d+$/.test(trimmed)) {
      const num = Number.parseInt(trimmed, 10);
      if (num > maxNum) maxNum = num;
    }
  }
  return formatSeriesEmployeeCode(maxNum + 1);
}

export interface EmployeeRenumberEntry {
  employee: EmployeeDoc;
  oldId: string;
  newId: string;
}

/**
 * Builds a deterministic renumbering plan mapping all employees to 01, 02, 03, ...
 * Returns only entries whose ID actually changes.
 */
export function buildEmployeeRenumberPlan(employees: EmployeeDoc[]): EmployeeRenumberEntry[] {
  const sorted = [...employees].sort((a, b) => {
    const dateCmp = (a.joiningDate || '').localeCompare(b.joiningDate || '');
    if (dateCmp !== 0) return dateCmp;
    const aTime = a.createdAt?.toMillis?.() ?? 0;
    const bTime = b.createdAt?.toMillis?.() ?? 0;
    if (aTime !== bTime) return aTime - bTime;
    return a.employeeId.localeCompare(b.employeeId, undefined, { numeric: true });
  });

  const plan: EmployeeRenumberEntry[] = [];
  sorted.forEach((employee, idx) => {
    const newId = formatSeriesEmployeeCode(idx + 1);
    if (employee.employeeId !== newId) {
      plan.push({ employee, oldId: employee.employeeId, newId });
    }
  });
  return plan;
}

export function normalizeMobile(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits.slice(0, 10);
}

export const MOBILE_AUTH_DOMAIN = 'mobile.amazontmk6.in';

export function mobileToAuthEmail(raw: string): string {
  const clean = normalizeMobile(raw);
  if (!LIMITS.mobilePattern.test(clean)) return '';
  return `${clean}@${MOBILE_AUTH_DOMAIN}`;
}

export function isSyntheticMobileEmail(email: string): boolean {
  return email.trim().toLowerCase().endsWith(`@${MOBILE_AUTH_DOMAIN}`);
}

export function formatUserVisibleEmail(email: string): string {
  const clean = email.trim();
  if (!clean || isSyntheticMobileEmail(clean)) return 'Mobile login only';
  return clean;
}

export type PortalRoute = 'home' | 'admin' | 'employee';

export function parsePortalRoute(pathname: string): PortalRoute {
  const clean = pathname.trim().toLowerCase().replace(/\/+$/, '');
  if (clean === '/admin' || clean.startsWith('/admin/')) return 'admin';
  if (clean === '/employee' || clean.startsWith('/employee/')) return 'employee';
  return 'home';
}

export interface EmployeeMascotMeta {
  index: number;
  name: string;
  tagline: string;
  bgClass: string;
  borderClass: string;
  textClass: string;
}

export const EMPLOYEE_MASCOTS: EmployeeMascotMeta[] = [
  { index: 0, name: 'Turbo Box', tagline: 'Speedy packer', bgClass: 'bg-amber-100', borderClass: 'border-amber-300', textClass: 'text-amber-900' },
  { index: 1, name: 'Captain Scan', tagline: 'Beep beep pro', bgClass: 'bg-sky-100', borderClass: 'border-sky-300', textClass: 'text-sky-900' },
  { index: 2, name: 'Chai Ninja', tagline: 'Powered by tea', bgClass: 'bg-orange-100', borderClass: 'border-orange-300', textClass: 'text-orange-900' },
  { index: 3, name: 'Helmet Duck', tagline: 'Safety first', bgClass: 'bg-yellow-100', borderClass: 'border-yellow-300', textClass: 'text-yellow-900' },
  { index: 4, name: 'Winky Tape', tagline: 'Sticks to it', bgClass: 'bg-emerald-100', borderClass: 'border-emerald-300', textClass: 'text-emerald-900' },
  { index: 5, name: 'Zoomy Bot', tagline: 'Shift legend', bgClass: 'bg-indigo-100', borderClass: 'border-indigo-300', textClass: 'text-indigo-900' },
  { index: 6, name: 'Samosa Boss', tagline: 'Snack captain', bgClass: 'bg-rose-100', borderClass: 'border-rose-300', textClass: 'text-rose-900' },
  { index: 7, name: 'Night Owl', tagline: 'Always awake', bgClass: 'bg-violet-100', borderClass: 'border-violet-300', textClass: 'text-violet-900' },
  { index: 8, name: 'Happy Cone', tagline: 'Good vibes', bgClass: 'bg-orange-50', borderClass: 'border-orange-300', textClass: 'text-orange-900' },
  { index: 9, name: 'Chill Panda', tagline: 'Zero stress', bgClass: 'bg-slate-100', borderClass: 'border-slate-300', textClass: 'text-slate-800' },
  { index: 10, name: 'Bolt Buddy', tagline: 'Quick mover', bgClass: 'bg-cyan-100', borderClass: 'border-cyan-300', textClass: 'text-cyan-900' },
  { index: 11, name: 'Smiley Crate', tagline: 'Always ready', bgClass: 'bg-lime-100', borderClass: 'border-lime-300', textClass: 'text-lime-900' },
];

/**
 * Returns a deterministic funny cartoon mascot character for any employee ID.
 * Numeric IDs (01, 02, 03, ...) map cleanly in sequence so adjacent staff
 * always get different characters.
 */
export function getEmployeeMascot(employeeId: string): EmployeeMascotMeta {
  const clean = (employeeId || '').trim().toUpperCase();
  if (!clean) return EMPLOYEE_MASCOTS[0];
  if (/^\d+$/.test(clean)) {
    const num = Number.parseInt(clean, 10);
    const idx = ((Math.max(1, num) - 1) % EMPLOYEE_MASCOTS.length + EMPLOYEE_MASCOTS.length) % EMPLOYEE_MASCOTS.length;
    return EMPLOYEE_MASCOTS[idx];
  }
  let hash = 0;
  for (let i = 0; i < clean.length; i += 1) {
    hash = (hash * 31 + clean.charCodeAt(i)) >>> 0;
  }
  return EMPLOYEE_MASCOTS[hash % EMPLOYEE_MASCOTS.length];
}

export const MIN_PASSWORD_LENGTH = 6;

export function validateMobilePasswordProvisionInput(params: {
  displayName: string;
  mobile: string;
  email?: string;
  employeeId?: string;
  password: string;
}): string | null {
  const name = params.displayName.trim();
  if (name.length < 1 || name.length > LIMITS.nameMax) {
    return `Full name must be between 1 and ${LIMITS.nameMax} characters.`;
  }
  const cleanMobile = normalizeMobile(params.mobile);
  const cleanEmail = (params.email ?? '').trim().toLowerCase();
  if (!cleanMobile && !cleanEmail) {
    return 'Enter a 10-digit mobile number (or an optional email address).';
  }
  if (params.mobile.trim() && !LIMITS.mobilePattern.test(cleanMobile)) {
    return 'Enter a valid 10-digit mobile number (e.g. 9876543210).';
  }
  if (cleanEmail && (!cleanEmail.includes('@') || cleanEmail.length > LIMITS.emailMax)) {
    return 'Enter a valid optional email address.';
  }
  const cleanEmpId = (params.employeeId ?? '').trim().toUpperCase();
  if (cleanEmpId && (cleanEmpId.length > LIMITS.empIdMax || !LIMITS.empIdPattern.test(cleanEmpId))) {
    return `Employee Code must use only letters, numbers, hyphens, or underscores (max ${LIMITS.empIdMax} characters).`;
  }
  if (params.password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  return null;
}

export function formatMobile(raw: string): string {
  const clean = normalizeMobile(raw);
  if (clean.length === 10) return `+91 ${clean.slice(0, 5)} ${clean.slice(5)}`;
  return clean;
}

export const PUNCH_PRESENT_MINUTES = 9 * 60; // 540 minutes (9h 00m)
export const PUNCH_HALF_DAY_MINUTES = 4 * 60 + 30; // 270 minutes (4h 30m)
export const INACTIVITY_ABSENT_LIMIT = 3;

export function normalizeAttendanceStatus(raw: unknown): PortalAttendanceStatus {
  if (raw === 'Absent') return 'Absent';
  if (raw === 'Half Day') return 'Half Day';
  if (raw === 'Weekoff' || raw === 'Week Off') return 'Weekoff';
  return 'Present';
}

export function getCurrentTimeHHMM(now: Date = new Date()): string {
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Calculates total worked minutes between two 24-hour HH:MM strings.
 * Handles overnight shifts crossing midnight (e.g. 22:00 -> 07:00 = 540m).
 */
export function calculatePunchMinutes(punchIn: string, punchOut: string): number {
  if (!LIMITS.timePattern.test(punchIn) || !LIMITS.timePattern.test(punchOut)) return 0;
  const [ih, im] = punchIn.split(':').map(Number);
  const [oh, om] = punchOut.split(':').map(Number);
  const start = ih * 60 + im;
  const end = oh * 60 + om;
  if (end === start) return 0;
  return end > start ? end - start : 1440 - start + end;
}

/**
 * Maps completed worked minutes to attendance status:
 * - >= 9h 00m (540m) -> Present
 * - >= 4h 30m (270m) and < 9h -> Half Day (includes 4h 30m to 5h window)
 * - < 4h 30m (or no punch for full day) -> Absent
 */
export function calculatePunchStatus(workedMinutes: number): 'Present' | 'Half Day' | 'Absent' {
  if (workedMinutes >= PUNCH_PRESENT_MINUTES) return 'Present';
  if (workedMinutes >= PUNCH_HALF_DAY_MINUTES) return 'Half Day';
  return 'Absent';
}

export function formatWorkedDuration(totalMinutes: number): string {
  if (!totalMinutes || totalMinutes <= 0) return '0h 00m';
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return `${hrs}h ${String(mins).padStart(2, '0')}m`;
}

export function formatTime12Hr(hhmm?: string): string {
  if (!hhmm || !LIMITS.timePattern.test(hhmm)) return '—';
  const [h, m] = hhmm.split(':').map(Number);
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

function shiftIsoDate(dateIso: string, deltaDays: number): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + deltaDays);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

/**
 * Computes consecutive absent/unpunched completed days looking back from yesterday
 * (bounded by joiningDate so brand-new employees are not flagged).
 * Weekoffs, Present, and Half Day break the streak.
 */
export function computeConsecutiveAbsentDays(params: {
  records: AttendanceDoc[];
  todayIso: string;
  joiningDate?: string;
  maxLookbackDays?: number;
}): { consecutiveAbsent: number; isInactiveRisk: boolean; absentDates: string[] } {
  const { records, todayIso, joiningDate, maxLookbackDays = 14 } = params;
  const byDate = new Map<string, AttendanceDoc>();
  records.forEach((r) => byDate.set(r.date, r));

  const absentDates: string[] = [];
  for (let offset = 1; offset <= maxLookbackDays; offset += 1) {
    const dayIso = shiftIsoDate(todayIso, -offset);
    if (joiningDate && LIMITS.datePattern.test(joiningDate) && dayIso < joiningDate) {
      break;
    }
    const rec = byDate.get(dayIso);
    if (rec && (rec.status === 'Present' || rec.status === 'Half Day' || rec.status === 'Weekoff')) {
      break;
    }
    absentDates.push(dayIso);
  }

  return {
    consecutiveAbsent: absentDates.length,
    isInactiveRisk: absentDates.length >= INACTIVITY_ABSENT_LIMIT,
    absentDates,
  };
}

export function makeUniqueAttendanceDocId(employeeId: string, date: string): string {
  return `${employeeId.trim().toUpperCase()}_${date.trim()}`;
}

export function getDayAndMonthLabels(dateStr: string): { dayName: string; monthName: string; full: string } {
  if (!LIMITS.datePattern.test(dateStr)) {
    return { dayName: '', monthName: '', full: dateStr };
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const dayName = dt.toLocaleDateString('en-IN', { weekday: 'long' });
  const monthName = dt.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  const full = dt.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  return { dayName, monthName, full };
}

export function getMonthGrid(monthStr: string): Array<{ date: string; day: number } | null> {
  if (!LIMITS.monthPattern.test(monthStr)) return [];
  const [y, m] = monthStr.split('-').map(Number);
  const firstDay = new Date(y, m - 1, 1);
  const daysInMonth = new Date(y, m, 0).getDate();
  const leadingBlanks = firstDay.getDay();
  const cells: Array<{ date: string; day: number } | null> = [];
  for (let i = 0; i < leadingBlanks; i += 1) cells.push(null);
  for (let d = 1; d <= daysInMonth; d += 1) {
    cells.push({
      date: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      day: d,
    });
  }
  return cells;
}

export function shiftCrossesMidnight(startTime: string, endTime: string): boolean {
  if (!LIMITS.timePattern.test(startTime) || !LIMITS.timePattern.test(endTime)) return false;
  return endTime <= startTime;
}

export function calculateAttendancePercentage(
  present: number,
  absent: number,
  halfDay: number = 0,
): number {
  const working = present + absent + halfDay;
  if (working <= 0) return 0;
  return Math.round(((present + halfDay * 0.5) / working) * 1000) / 10;
}

export interface EmployeeAttendanceSummary {
  employeeId: string;
  employeeName: string;
  designation: string;
  shiftName: string;
  present: number;
  halfDay: number;
  absent: number;
  weekoff: number;
  totalMarked: number;
  attendancePct: number;
}

export function summarizeAttendanceByEmployee(
  records: AttendanceDoc[],
  employees: EmployeeDoc[],
): EmployeeAttendanceSummary[] {
  const map = new Map<string, EmployeeAttendanceSummary>();

  employees.forEach((emp) => {
    map.set(emp.employeeId, {
      employeeId: emp.employeeId,
      employeeName: emp.name,
      designation: emp.designation,
      shiftName: emp.shiftName,
      present: 0,
      halfDay: 0,
      absent: 0,
      weekoff: 0,
      totalMarked: 0,
      attendancePct: 0,
    });
  });

  records.forEach((rec) => {
    const entry = map.get(rec.employeeId) ?? {
      employeeId: rec.employeeId,
      employeeName: rec.employeeName,
      designation: rec.designation,
      shiftName: rec.shiftName,
      present: 0,
      halfDay: 0,
      absent: 0,
      weekoff: 0,
      totalMarked: 0,
      attendancePct: 0,
    };
    if (rec.status === 'Present') entry.present += 1;
    else if (rec.status === 'Half Day') entry.halfDay += 1;
    else if (rec.status === 'Absent') entry.absent += 1;
    else if (rec.status === 'Weekoff') entry.weekoff += 1;
    entry.totalMarked = entry.present + entry.halfDay + entry.absent + entry.weekoff;
    entry.attendancePct = calculateAttendancePercentage(entry.present, entry.absent, entry.halfDay);
    map.set(rec.employeeId, entry);
  });

  return Array.from(map.values()).sort((a, b) =>
    a.employeeId.localeCompare(b.employeeId, undefined, { numeric: true }),
  );
}

export function validateLeaveDateRange(startDate: string, endDate: string, reason: string): string | null {
  if (!LIMITS.datePattern.test(startDate) || !LIMITS.datePattern.test(endDate)) {
    return 'Select valid start and end dates.';
  }
  if (endDate < startDate) {
    return 'End date cannot be earlier than start date.';
  }
  const trimmed = reason.trim();
  if (trimmed.length < LIMITS.leaveReasonMin || trimmed.length > LIMITS.leaveReasonMax) {
    return `Leave reason must be between ${LIMITS.leaveReasonMin} and ${LIMITS.leaveReasonMax} characters.`;
  }
  return null;
}

export function makeShiftScheduleDocId(employeeId: string, date: string): string {
  return `${employeeId.trim().toUpperCase()}_${date.trim()}`;
}

export interface WeekDayMeta {
  date: string;
  dayShort: string;
  dayNum: string;
  monthShort: string;
  fullLabel: string;
}

/**
 * Returns the 7 days (Monday through Sunday) for the week containing anchorIso.
 */
export function getWeekDates(anchorIso: string): WeekDayMeta[] {
  const safeIso = LIMITS.datePattern.test(anchorIso) ? anchorIso : getTodayIso();
  const [y, m, d] = safeIso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const dayOfWeek = dt.getDay(); // 0 = Sun, 1 = Mon, ...
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const monday = new Date(y, m - 1, d + diffToMonday);

  const days: WeekDayMeta[] = [];
  for (let i = 0; i < 7; i += 1) {
    const cur = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    const iso = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(cur.getDate()).padStart(2, '0')}`;
    const dayShort = cur.toLocaleDateString('en-IN', { weekday: 'short' });
    const monthShort = cur.toLocaleDateString('en-IN', { month: 'short' });
    const dayNum = String(cur.getDate()).padStart(2, '0');
    days.push({
      date: iso,
      dayShort,
      dayNum,
      monthShort,
      fullLabel: `${dayShort}, ${dayNum} ${monthShort}`,
    });
  }
  return days;
}

export function shiftWeekAnchor(anchorIso: string, deltaWeeks: number): string {
  const safeIso = LIMITS.datePattern.test(anchorIso) ? anchorIso : getTodayIso();
  return shiftIsoDate(safeIso, deltaWeeks * 7);
}

export function formatWeekRangeLabel(weekDays: WeekDayMeta[]): string {
  if (weekDays.length === 0) return '';
  const first = weekDays[0];
  const last = weekDays[weekDays.length - 1];
  const lastYear = last.date.slice(0, 4);
  return `${first.dayNum} ${first.monthShort} – ${last.dayNum} ${last.monthShort} ${lastYear}`;
}

export interface ResolvedEmployeeShift {
  shiftId: string;
  shiftName: string;
  startTime: string;
  endTime: string;
  isOverride: boolean;
  isWeekoff: boolean;
}

/**
 * Resolves the effective shift for an employee on a specific YYYY-MM-DD date.
 * Prefers a day-specific /shift_schedules record; falls back to employee's default shift.
 */
export function resolveEmployeeShiftForDate(params: {
  employee: Pick<EmployeeDoc, 'employeeId' | 'shiftId' | 'shiftName'>;
  date: string;
  schedulesByKey: Record<string, ShiftScheduleDoc>;
  shifts: ShiftDoc[];
}): ResolvedEmployeeShift {
  const { employee, date, schedulesByKey, shifts } = params;
  const key = makeShiftScheduleDocId(employee.employeeId, date);
  const override = schedulesByKey[key];
  if (override) {
    return {
      shiftId: override.shiftId,
      shiftName: override.shiftName,
      startTime: override.startTime || '',
      endTime: override.endTime || '',
      isOverride: true,
      isWeekoff: override.shiftId === WEEKOFF_SHIFT_ID,
    };
  }
  const matched = shifts.find((s) => s.shiftId === employee.shiftId);
  return {
    shiftId: employee.shiftId,
    shiftName: matched?.name || employee.shiftName || 'Assigned Shift',
    startTime: matched?.startTime || '',
    endTime: matched?.endTime || '',
    isOverride: false,
    isWeekoff: employee.shiftId === WEEKOFF_SHIFT_ID,
  };
}

export function validateEmployeeQueryInput(params: {
  category: string;
  subject: string;
  message: string;
}): string | null {
  if (!QUERY_CATEGORIES.includes(params.category as QueryCategory)) {
    return 'Select a valid query category.';
  }
  const subject = params.subject.trim();
  if (subject.length < LIMITS.querySubjectMin || subject.length > LIMITS.querySubjectMax) {
    return `Subject must be between ${LIMITS.querySubjectMin} and ${LIMITS.querySubjectMax} characters.`;
  }
  const message = params.message.trim();
  if (message.length < LIMITS.queryMessageMin || message.length > LIMITS.queryMessageMax) {
    return `Message must be between ${LIMITS.queryMessageMin} and ${LIMITS.queryMessageMax} characters.`;
  }
  return null;
}

export function validateUserAccountInput(params: {
  uid: string;
  email: string;
  displayName: string;
  mobile: string;
  role: 'admin' | 'employee';
  adminId?: string;
  employeeId: string;
}): string | null {
  const uid = params.uid.trim();
  if (!uid || uid.length > 128 || !LIMITS.idPattern.test(uid)) {
    return 'Invalid Firebase Auth UID. Copy the exact User UID from Firebase Console → Authentication → Users (letters, numbers, hyphens, or underscores only — no dots or spaces).';
  }
  const email = params.email.trim().toLowerCase();
  if (email.length < 3 || email.length > LIMITS.emailMax || !email.includes('@')) {
    return 'Enter a valid email address (3 to 160 characters).';
  }
  const displayName = params.displayName.trim();
  if (displayName.length < 1 || displayName.length > LIMITS.nameMax) {
    return `Display name must be between 1 and ${LIMITS.nameMax} characters.`;
  }
  const cleanMobile = params.mobile.trim() ? normalizeMobile(params.mobile) : '';
  if (cleanMobile && !LIMITS.mobilePattern.test(cleanMobile)) {
    return 'Mobile number must be 10 digits or left blank.';
  }
  const cleanAdminId = (params.adminId ?? '').trim().toUpperCase();
  if (cleanAdminId && (cleanAdminId.length > 40 || !LIMITS.empIdPattern.test(cleanAdminId))) {
    return 'Admin ID must use only letters, numbers, hyphens, or underscores (max 40 characters).';
  }
  const cleanEmpId = params.employeeId.trim().toUpperCase();
  if (cleanEmpId && (cleanEmpId.length > LIMITS.empIdMax || !LIMITS.empIdPattern.test(cleanEmpId))) {
    return `Employee ID must use only letters, numbers, hyphens, or underscores (max ${LIMITS.empIdMax} characters).`;
  }
  return null;
}

export function formatCopyableAttendanceReport(params: {
  title: string;
  subtitle: string;
  rows: Array<{
    employeeId: string;
    employeeName: string;
    designation: string;
    status: string;
    shiftName: string;
    date?: string;
  }>;
}): string {
  const present = params.rows.filter((r) => r.status === 'Present').length;
  const absent = params.rows.filter((r) => r.status === 'Absent').length;
  const weekoff = params.rows.filter((r) => r.status === 'Weekoff').length;
  const notMarked = params.rows.filter((r) => r.status === 'Not Marked').length;
  const pct = calculateAttendancePercentage(present, absent);

  const lines = [
    `*${params.title}*`,
    params.subtitle,
    `Summary: Present ${present} | Absent ${absent} | Weekoff ${weekoff} | Blank ${notMarked} | ${pct}%`,
    '----------------------------------------',
    ...params.rows.map((r) =>
      `${r.date ? `${r.date} | ` : ''}${r.employeeId} | ${r.employeeName} (${r.designation}) | ${r.status} | ${r.shiftName}`,
    ),
  ];
  return lines.join('\n');
}

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentMonthIso(): string {
  return getTodayIso().slice(0, 7);
}
