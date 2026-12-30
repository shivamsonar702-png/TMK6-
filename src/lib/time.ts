/**
 * Local date/time helpers and night-shift-aware working hours calculation.
 * All dates use YYYY-MM-DD in local time; times use 24-hour HH:MM.
 */

export const FULL_DAY_MINUTES = 9 * 60; // 540 minutes (9 hours)
export const HALF_DAY_MIN_MINUTES = 4 * 60; // 240 minutes (4 hours)
export const HALF_DAY_MAX_MINUTES = 5 * 60; // 300 minutes (5 hours)

/**
 * Automatic attendance status based on worked minutes:
 * - 9 hours or more (>= 540m) -> Present
 * - Less than 4 hours (< 240m) -> Absent
 * - 4h 00m to 5h 00m (and up to 8h 59m) -> Half Day
 */
export function getAutoStatusFromMinutes(
  minutes: number,
): 'Present' | 'Half Day' | 'Absent' | null {
  if (!minutes || minutes <= 0) return null;
  if (minutes >= FULL_DAY_MINUTES) return 'Present';
  if (minutes < HALF_DAY_MIN_MINUTES) return 'Absent';
  return 'Half Day';
}

export function getAutoStatusMessage(minutes: number): string | null {
  if (!minutes || minutes <= 0) return null;
  if (minutes >= FULL_DAY_MINUTES) {
    return '9 hours or more worked — automatically marked Present.';
  }
  if (minutes < HALF_DAY_MIN_MINUTES) {
    return 'Less than 4 hours worked — automatically marked Absent.';
  }
  if (minutes <= HALF_DAY_MAX_MINUTES) {
    return 'Between 4h and 5h worked — automatically marked Half Day.';
  }
  return 'Under 9 hours worked — automatically marked Half Day.';
}

export function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentMonthString(): string {
  return getTodayDateString().slice(0, 7);
}

export function getCurrentTimeString(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function isValidTimeFormat(value: string): boolean {
  return /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(value);
}

export function timeToMinutes(value: string): number {
  const [h, m] = value.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Calculates total working minutes between inTime and outTime (HH:MM).
 * Automatically handles night shifts that cross midnight:
 * e.g. inTime "22:00", outTime "06:00" -> 480 minutes (8h 0m).
 * Returns { minutes, crossesMidnight }.
 */
export function calculateWorkDuration(
  inTime: string,
  outTime: string,
): { minutes: number; crossesMidnight: boolean } {
  if (!inTime || !outTime) {
    return { minutes: 0, crossesMidnight: false };
  }
  if (!isValidTimeFormat(inTime) || !isValidTimeFormat(outTime)) {
    return { minutes: 0, crossesMidnight: false };
  }

  const start = timeToMinutes(inTime);
  const end = timeToMinutes(outTime);

  if (end === start) {
    return { minutes: 0, crossesMidnight: false };
  }

  if (end > start) {
    return { minutes: end - start, crossesMidnight: false };
  }

  // Night shift crossing midnight
  return { minutes: 1440 - start + end, crossesMidnight: true };
}

export function formatMinutesAsHours(totalMinutes: number): string {
  if (!totalMinutes || totalMinutes <= 0) return '0h 00m';
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return `${hrs}h ${String(mins).padStart(2, '0')}m`;
}

export function formatMinutesAsDecimal(totalMinutes: number): string {
  if (!totalMinutes || totalMinutes <= 0) return '0.00';
  return (totalMinutes / 60).toFixed(2);
}

export function formatTime12Hour(time24: string): string {
  if (!time24 || !isValidTimeFormat(time24)) return '—';
  const [h, m] = time24.split(':').map(Number);
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

export function formatDisplayDate(dateStr: string): string {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDisplayMonth(monthStr: string): string {
  if (!/^[0-9]{4}-[0-9]{2}$/.test(monthStr)) return monthStr;
  const [y, m] = monthStr.split('-').map(Number);
  const date = new Date(y, m - 1, 1);
  return date.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });
}

export function shiftDateByDays(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + delta);
  const ny = date.getFullYear();
  const nm = String(date.getMonth() + 1).padStart(2, '0');
  const nd = String(date.getDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

export function makeAttendanceDocId(employeeDocId: string, date: string): string {
  return `${employeeDocId}_${date}`;
}

export function normalizeEmployeeId(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '-');
}
