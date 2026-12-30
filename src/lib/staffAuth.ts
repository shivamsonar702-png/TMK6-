import {
  DEFAULT_STAFF_ROLE,
  Employee,
  EmployeeFormInput,
  FIELD_LIMITS,
  STAFF_ROLES,
  StaffProfile,
  StaffRole,
} from '../types/attendance';

const ACTIVE_PROFILE_KEY = 'amazontmk6_active_profile_v1';
const SAVED_PROFILES_KEY = 'amazontmk6_saved_profiles_v1';
const MAX_SAVED_PROFILES = 6;

/**
 * Keeps only digits from a mobile input and drops a leading country code (+91 / 0)
 * when a user pastes a full Indian mobile number.
 */
export function normalizeMobileNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits.slice(0, 10);
}

export function formatMobileDisplay(mobile: string): string {
  const clean = normalizeMobileNumber(mobile);
  if (clean.length === 10) {
    return `+91 ${clean.slice(0, 5)} ${clean.slice(5)}`;
  }
  if (clean.length > 5) {
    return `+91 ${clean.slice(0, 5)} ${clean.slice(5)}`;
  }
  return clean ? `+91 ${clean}` : '';
}

export function isValidStaffRole(value: unknown): value is StaffRole {
  return typeof value === 'string' && (STAFF_ROLES as readonly string[]).includes(value);
}

export function normalizeStaffRole(value: unknown): StaffRole {
  return isValidStaffRole(value) ? value : DEFAULT_STAFF_ROLE;
}

export function validateStaffProfileInput(input: {
  mobile: string;
  name: string;
  role: string;
}): string | null {
  const mobile = normalizeMobileNumber(input.mobile);
  const name = input.name.trim();

  if (!FIELD_LIMITS.mobilePattern.test(mobile)) {
    return 'Enter a valid 10-digit mobile number.';
  }
  if (name.length < FIELD_LIMITS.nameMin || name.length > FIELD_LIMITS.nameMax) {
    return `Enter your name (1 to ${FIELD_LIMITS.nameMax} characters).`;
  }
  if (!isValidStaffRole(input.role)) {
    return 'Please select your role.';
  }
  return null;
}

export function buildStaffProfile(input: {
  mobile: string;
  name: string;
  role: StaffRole;
  nowIso?: string;
}): StaffProfile {
  return {
    mobile: normalizeMobileNumber(input.mobile),
    name: input.name.trim(),
    role: input.role,
    lastLoginAt: input.nowIso ?? new Date().toISOString(),
  };
}

export function upsertSavedProfile(
  existing: StaffProfile[],
  profile: StaffProfile,
): StaffProfile[] {
  const filtered = existing.filter((p) => p.mobile !== profile.mobile);
  return [profile, ...filtered].slice(0, MAX_SAVED_PROFILES);
}

export function findProfileByMobile(
  profiles: StaffProfile[],
  mobile: string,
): StaffProfile | null {
  const clean = normalizeMobileNumber(mobile);
  if (clean.length !== 10) return null;
  return profiles.find((p) => p.mobile === clean) ?? null;
}

export function getFirstName(fullName: string | null | undefined): string {
  const trimmed = (fullName ?? '').trim();
  if (!trimmed) return 'User';
  return trimmed.split(/\s+/)[0];
}

export function loadActiveStaffProfile(): StaffProfile | null {
  try {
    const raw = window.localStorage.getItem(ACTIVE_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StaffProfile>;
    if (
      typeof parsed.mobile === 'string' &&
      FIELD_LIMITS.mobilePattern.test(parsed.mobile) &&
      typeof parsed.name === 'string' &&
      parsed.name.trim().length >= 1 &&
      isValidStaffRole(parsed.role)
    ) {
      return {
        mobile: parsed.mobile,
        name: parsed.name.trim(),
        role: parsed.role,
        lastLoginAt: typeof parsed.lastLoginAt === 'string' ? parsed.lastLoginAt : '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveActiveStaffProfile(profile: StaffProfile): void {
  try {
    window.localStorage.setItem(ACTIVE_PROFILE_KEY, JSON.stringify(profile));
    const saved = loadSavedStaffProfiles();
    const updated = upsertSavedProfile(saved, profile);
    window.localStorage.setItem(SAVED_PROFILES_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearActiveStaffProfile(): void {
  try {
    window.localStorage.removeItem(ACTIVE_PROFILE_KEY);
  } catch {
    // Ignore
  }
}

export function loadSavedStaffProfiles(): StaffProfile[] {
  try {
    const raw = window.localStorage.getItem(SAVED_PROFILES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is StaffProfile =>
          item &&
          typeof item.mobile === 'string' &&
          FIELD_LIMITS.mobilePattern.test(item.mobile) &&
          typeof item.name === 'string' &&
          item.name.trim().length >= 1 &&
          isValidStaffRole(item.role),
      )
      .slice(0, MAX_SAVED_PROFILES);
  } catch {
    return [];
  }
}

export function removeSavedStaffProfile(mobile: string): StaffProfile[] {
  const clean = normalizeMobileNumber(mobile);
  const next = loadSavedStaffProfiles().filter((p) => p.mobile !== clean);
  try {
    window.localStorage.setItem(SAVED_PROFILES_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

export function getRoleDefaults(role: StaffRole): { department: string; shift: string } {
  switch (role) {
    case 'Picker / Packer':
      return { department: 'Picking', shift: 'Day' };
    case 'Shift Incharge':
      return { department: 'Operations', shift: 'Day' };
    case 'Sr. Shift Incharge':
      return { department: 'Operations', shift: 'General' };
    case 'Store Manager':
      return { department: 'Management', shift: 'General' };
  }
}

export function generateEmployeeIdFromMobile(mobile: string, existingIds: string[]): string {
  const used = new Set(existingIds.map((id) => id.trim().toUpperCase()));
  const clean = normalizeMobileNumber(mobile);

  if (clean.length === 10) {
    const candidates = [
      `TMK6-${clean.slice(-4)}`,
      `TMK6-${clean.slice(-6)}`,
      `TMK6-${clean}`,
    ];
    for (const candidate of candidates) {
      if (!used.has(candidate.toUpperCase())) {
        return candidate;
      }
    }
  }

  let seq = existingIds.length + 1;
  while (used.has(`TMK6-${String(seq).padStart(3, '0')}`)) {
    seq += 1;
  }
  return `TMK6-${String(seq).padStart(3, '0')}`;
}

export interface ProfileSheetUpsert {
  mode: 'create' | 'update' | 'noop';
  employeeId: string;
  input: EmployeeFormInput;
}

/**
 * Builds an employee sheet create/update action from a logged-in staff profile.
 * Deduplicates by mobile number (or previousMobile when a user edits their phone).
 */
export function buildEmployeeUpsertFromProfile(
  profile: StaffProfile,
  existingEmployees: Employee[],
  previousMobile?: string,
): ProfileSheetUpsert {
  const cleanMobile = normalizeMobileNumber(profile.mobile);
  const cleanPrev = previousMobile ? normalizeMobileNumber(previousMobile) : '';
  const cleanName = profile.name.trim();
  const defaults = getRoleDefaults(profile.role);

  const match =
    existingEmployees.find((e) => e.phone && normalizeMobileNumber(e.phone) === cleanMobile) ??
    (cleanPrev
      ? existingEmployees.find((e) => e.phone && normalizeMobileNumber(e.phone) === cleanPrev)
      : undefined);

  if (match) {
    const existingRole = isValidStaffRole(match.role) ? match.role : DEFAULT_STAFF_ROLE;
    const prevDefaults = getRoleDefaults(existingRole);
    const shouldUpdateDept = match.department === prevDefaults.department;
    const shouldUpdateShift = match.shift === prevDefaults.shift;

    const nextDept = shouldUpdateDept ? defaults.department : match.department;
    const nextShift = shouldUpdateShift ? defaults.shift : match.shift;

    const isUnchanged =
      match.name === cleanName &&
      existingRole === profile.role &&
      (match.phone ?? '') === cleanMobile &&
      match.department === nextDept &&
      match.shift === nextShift;

    return {
      mode: isUnchanged ? 'noop' : 'update',
      employeeId: match.employeeId,
      input: {
        employeeId: match.employeeId,
        name: cleanName,
        role: profile.role,
        phone: cleanMobile,
        department: nextDept,
        shift: nextShift,
      },
    };
  }

  const employeeId = generateEmployeeIdFromMobile(
    cleanMobile,
    existingEmployees.map((e) => e.employeeId),
  );

  return {
    mode: 'create',
    employeeId,
    input: {
      employeeId,
      name: cleanName,
      role: profile.role,
      phone: cleanMobile,
      department: defaults.department,
      shift: defaults.shift,
    },
  };
}

/**
 * Builds a complete EmployeeFormInput from the quick inline "Add Row Below" form.
 */
export function buildQuickSheetEmployeeInput(
  input: { mobile: string; name: string; role: StaffRole },
  existingEmployees: Employee[],
): EmployeeFormInput {
  const cleanMobile = normalizeMobileNumber(input.mobile);
  const defaults = getRoleDefaults(input.role);
  const employeeId = generateEmployeeIdFromMobile(
    cleanMobile,
    existingEmployees.map((e) => e.employeeId),
  );
  return {
    employeeId,
    name: input.name.trim(),
    role: input.role,
    phone: cleanMobile,
    department: defaults.department,
    shift: defaults.shift,
  };
}

