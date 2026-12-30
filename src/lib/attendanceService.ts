import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AdminUserRecord,
  AttendanceRecord,
  AttendanceStatus,
  DEFAULT_STAFF_ROLE,
  Employee,
  EmployeeFormInput,
  FIELD_LIMITS,
  PRIMARY_ADMIN_EMAIL,
  StaffProfile,
  StaffRole,
} from '../types/attendance';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  buildEmployeeUpsertFromProfile,
  isValidStaffRole,
  normalizeMobileNumber,
} from './staffAuth';
import {
  calculateWorkDuration,
  getAutoStatusFromMinutes,
  makeAttendanceDocId,
  normalizeEmployeeId,
} from './time';

const EMPLOYEES_COLLECTION = 'employees';
const ATTENDANCE_COLLECTION = 'attendance';
const ADMINS_COLLECTION = 'admins';
const STAFF_PROFILES_COLLECTION = 'staffProfiles';

export function validateEmployeeInput(input: EmployeeFormInput): string | null {
  const employeeId = normalizeEmployeeId(input.employeeId);
  const name = input.name.trim();
  const department = input.department.trim();
  const shift = input.shift.trim();
  const phone = input.phone.trim() ? normalizeMobileNumber(input.phone) : '';

  if (
    employeeId.length < FIELD_LIMITS.employeeIdMin ||
    employeeId.length > FIELD_LIMITS.employeeIdMax ||
    !FIELD_LIMITS.employeeIdPattern.test(employeeId)
  ) {
    return 'Employee ID must be 1–32 characters using letters, numbers, hyphens, or underscores.';
  }
  if (name.length < FIELD_LIMITS.nameMin || name.length > FIELD_LIMITS.nameMax) {
    return `Name must be between 1 and ${FIELD_LIMITS.nameMax} characters.`;
  }
  if (!isValidStaffRole(input.role)) {
    return 'Please select a valid employee role.';
  }
  if (input.phone.trim() && !FIELD_LIMITS.mobilePattern.test(phone)) {
    return 'Mobile number must be exactly 10 digits (or leave blank).';
  }
  if (
    department.length < FIELD_LIMITS.departmentMin ||
    department.length > FIELD_LIMITS.departmentMax
  ) {
    return `Department must be between 1 and ${FIELD_LIMITS.departmentMax} characters.`;
  }
  if (shift.length < FIELD_LIMITS.shiftMin || shift.length > FIELD_LIMITS.shiftMax) {
    return `Shift must be between 1 and ${FIELD_LIMITS.shiftMax} characters.`;
  }
  return null;
}

export async function saveCloudStaffProfile(profile: StaffProfile): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const uid = user.uid;
  const path = `${STAFF_PROFILES_COLLECTION}/${uid}`;
  const ref = doc(db, STAFF_PROFILES_COLLECTION, uid);
  const cleanMobile = normalizeMobileNumber(profile.mobile);
  const cleanName = profile.name.trim();
  if (
    !FIELD_LIMITS.mobilePattern.test(cleanMobile) ||
    !cleanName ||
    !isValidStaffRole(profile.role)
  ) {
    return;
  }
  try {
    await runTransaction(db, async (tx) => {
      const existing = await tx.get(ref);
      if (existing.exists()) {
        tx.update(ref, {
          mobile: cleanMobile,
          name: cleanName,
          role: profile.role,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(ref, {
          uid,
          mobile: cleanMobile,
          name: cleanName,
          role: profile.role,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchCloudStaffProfile(uid: string): Promise<StaffProfile | null> {
  if (!uid || !FIELD_LIMITS.uidPattern.test(uid)) return null;
  const path = `${STAFF_PROFILES_COLLECTION}/${uid}`;
  try {
    const snap = await getDoc(doc(db, STAFF_PROFILES_COLLECTION, uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    const mobile = typeof data.mobile === 'string' ? data.mobile : '';
    const name = typeof data.name === 'string' ? data.name : '';
    const role = isValidStaffRole(data.role) ? data.role : DEFAULT_STAFF_ROLE;
    if (!FIELD_LIMITS.mobilePattern.test(mobile) || !name) return null;
    return {
      mobile,
      name,
      role,
      lastLoginAt: new Date().toISOString(),
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('Missing or insufficient permissions')) {
      return null;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function checkUserIsCoAdmin(uid: string): Promise<boolean> {
  if (!uid || !FIELD_LIMITS.uidPattern.test(uid)) return false;
  const path = `${ADMINS_COLLECTION}/${uid}`;
  try {
    const snap = await getDoc(doc(db, ADMINS_COLLECTION, uid));
    return snap.exists();
  } catch (error) {
    // Non-admins querying their own missing doc might get permission denied in edge cases
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('Missing or insufficient permissions')) {
      return false;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeEmployees(
  onData: (employees: Employee[]) => void,
  onError: (err: Error) => void,
): () => void {
  const q = query(collection(db, EMPLOYEES_COLLECTION), limit(500));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: Employee[] = snapshot.docs.map((d) => {
        const data = d.data();
        const role: StaffRole = isValidStaffRole(data.role) ? data.role : DEFAULT_STAFF_ROLE;
        return {
          employeeId: String(data.employeeId ?? d.id),
          name: String(data.name ?? ''),
          role,
          phone: typeof data.phone === 'string' ? data.phone : '',
          department: String(data.department ?? ''),
          shift: String(data.shift ?? ''),
          createdBy: String(data.createdBy ?? ''),
          updatedBy: String(data.updatedBy ?? ''),
          createdAt: (data.createdAt as Timestamp) ?? null,
          updatedAt: (data.updatedAt as Timestamp) ?? null,
        };
      });
      rows.sort((a, b) => {
        const aMs = a.createdAt?.toMillis?.() ?? Number.MAX_SAFE_INTEGER;
        const bMs = b.createdAt?.toMillis?.() ?? Number.MAX_SAFE_INTEGER;
        if (aMs !== bMs) return aMs - bMs;
        return a.employeeId.localeCompare(b.employeeId, undefined, { numeric: true });
      });
      onData(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, EMPLOYEES_COLLECTION);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    },
  );
}

export function subscribeDailyAttendance(
  date: string,
  onData: (records: Record<string, AttendanceRecord>) => void,
  onError: (err: Error) => void,
): () => void {
  const q = query(
    collection(db, ATTENDANCE_COLLECTION),
    where('date', '==', date),
    limit(500),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const map: Record<string, AttendanceRecord> = {};
      snapshot.docs.forEach((d) => {
        const rec = mapAttendanceDoc(d.id, d.data());
        map[rec.employeeDocId] = rec;
      });
      onData(map);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, ATTENDANCE_COLLECTION);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    },
  );
}

export async function fetchMonthlyAttendance(month: string): Promise<AttendanceRecord[]> {
  if (!FIELD_LIMITS.monthPattern.test(month)) {
    throw new Error('Invalid month format. Expected YYYY-MM.');
  }
  try {
    const q = query(
      collection(db, ATTENDANCE_COLLECTION),
      where('month', '==', month),
      limit(3000),
    );
    const snapshot = await getDocs(q);
    const rows = snapshot.docs.map((d) => mapAttendanceDoc(d.id, d.data()));
    rows.sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return a.employeeName.localeCompare(b.employeeName, undefined, { sensitivity: 'base' });
    });
    return rows;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, ATTENDANCE_COLLECTION);
  }
}

export async function fetchDailyAttendanceList(date: string): Promise<AttendanceRecord[]> {
  if (!FIELD_LIMITS.datePattern.test(date)) {
    throw new Error('Invalid date format. Expected YYYY-MM-DD.');
  }
  try {
    const q = query(
      collection(db, ATTENDANCE_COLLECTION),
      where('date', '==', date),
      limit(500),
    );
    const snapshot = await getDocs(q);
    const rows = snapshot.docs.map((d) => mapAttendanceDoc(d.id, d.data()));
    rows.sort((a, b) =>
      a.employeeName.localeCompare(b.employeeName, undefined, { sensitivity: 'base' }),
    );
    return rows;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, ATTENDANCE_COLLECTION);
  }
}

function mapAttendanceDoc(id: string, data: Record<string, unknown>): AttendanceRecord {
  const role: StaffRole = isValidStaffRole(data.role) ? data.role : DEFAULT_STAFF_ROLE;
  return {
    id,
    employeeDocId: String(data.employeeDocId ?? ''),
    employeeId: String(data.employeeId ?? ''),
    employeeName: String(data.employeeName ?? ''),
    role,
    department: String(data.department ?? ''),
    shift: String(data.shift ?? ''),
    date: String(data.date ?? ''),
    month: String(data.month ?? ''),
    status: (data.status as AttendanceStatus) ?? 'Present',
    inTime: String(data.inTime ?? ''),
    outTime: String(data.outTime ?? ''),
    totalMinutes: typeof data.totalMinutes === 'number' ? data.totalMinutes : 0,
    updatedBy: String(data.updatedBy ?? ''),
    createdAt: (data.createdAt as Timestamp) ?? null,
    updatedAt: (data.updatedAt as Timestamp) ?? null,
  };
}

export async function addEmployee(input: EmployeeFormInput): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Admin login is required to add employees.');

  const validationError = validateEmployeeInput(input);
  if (validationError) throw new Error(validationError);

  const employeeId = normalizeEmployeeId(input.employeeId);
  const phone = input.phone.trim() ? normalizeMobileNumber(input.phone) : '';
  const role: StaffRole = isValidStaffRole(input.role) ? input.role : DEFAULT_STAFF_ROLE;
  const ref = doc(db, EMPLOYEES_COLLECTION, employeeId);
  const path = `${EMPLOYEES_COLLECTION}/${employeeId}`;

  try {
    await runTransaction(db, async (tx) => {
      const existing = await tx.get(ref);
      if (existing.exists()) {
        throw new Error(`Employee ID "${employeeId}" already exists.`);
      }
      tx.set(ref, {
        employeeId,
        name: input.name.trim(),
        role,
        phone,
        department: input.department.trim(),
        shift: input.shift.trim(),
        createdBy: uid,
        updatedBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('already exists')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateEmployee(
  employeeId: string,
  updates: Pick<EmployeeFormInput, 'name' | 'role' | 'phone' | 'department' | 'shift'>,
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Admin login is required to edit employees.');

  const validationError = validateEmployeeInput({ employeeId, ...updates });
  if (validationError) throw new Error(validationError);

  const phone = updates.phone.trim() ? normalizeMobileNumber(updates.phone) : '';
  const role: StaffRole = isValidStaffRole(updates.role) ? updates.role : DEFAULT_STAFF_ROLE;
  const ref = doc(db, EMPLOYEES_COLLECTION, employeeId);
  const path = `${EMPLOYEES_COLLECTION}/${employeeId}`;

  try {
    await updateDoc(ref, {
      name: updates.name.trim(),
      role,
      phone,
      department: updates.department.trim(),
      shift: updates.shift.trim(),
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncEmployeeFromProfile(
  profile: StaffProfile,
  existingEmployees: Employee[],
  previousMobile?: string,
): Promise<{ action: 'create' | 'update' | 'noop'; employeeId: string }> {
  const plan = buildEmployeeUpsertFromProfile(profile, existingEmployees, previousMobile);
  if (plan.mode === 'noop') {
    return { action: 'noop', employeeId: plan.employeeId };
  }
  if (plan.mode === 'create') {
    await addEmployee(plan.input);
    return { action: 'create', employeeId: plan.employeeId };
  }
  await updateEmployee(plan.employeeId, {
    name: plan.input.name,
    role: plan.input.role,
    phone: plan.input.phone,
    department: plan.input.department,
    shift: plan.input.shift,
  });
  return { action: 'update', employeeId: plan.employeeId };
}

export async function deleteEmployee(
  employeeId: string,
  alsoDeleteAttendance: boolean,
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Admin login is required to delete employees.');

  const empRef = doc(db, EMPLOYEES_COLLECTION, employeeId);
  const path = `${EMPLOYEES_COLLECTION}/${employeeId}`;

  try {
    if (alsoDeleteAttendance) {
      const attQuery = query(
        collection(db, ATTENDANCE_COLLECTION),
        where('employeeDocId', '==', employeeId),
        limit(1000),
      );
      const attSnap = await getDocs(attQuery);
      const docsToDelete = [...attSnap.docs.map((d) => d.ref), empRef];
      for (let i = 0; i < docsToDelete.length; i += 400) {
        const batch = writeBatch(db);
        docsToDelete.slice(i, i + 400).forEach((ref) => batch.delete(ref));
        await batch.commit();
      }
    } else {
      await deleteDoc(empRef);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveAttendanceRecord(params: {
  employee: Employee;
  date: string;
  status: AttendanceStatus;
  inTime: string;
  outTime: string;
  allowManualOverride?: boolean;
}): Promise<{ savedStatus: AttendanceStatus; autoApplied: boolean }> {
  const user = auth.currentUser;
  const uid = user?.uid;
  if (!uid) throw new Error('Admin login is required to mark attendance.');

  const isPrimaryAdmin =
    Boolean(user.emailVerified) &&
    user.email?.toLowerCase() === PRIMARY_ADMIN_EMAIL.toLowerCase();

  const { employee, date, status, allowManualOverride = false } = params;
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

  const canManualOverride = isPrimaryAdmin && allowManualOverride;
  const autoStatus = !isWeekOff ? getAutoStatusFromMinutes(minutes) : null;
  const effectiveStatus: AttendanceStatus =
    !isWeekOff && autoStatus && !canManualOverride ? autoStatus : status;
  const autoApplied = Boolean(!isWeekOff && autoStatus && !canManualOverride && autoStatus !== status);

  // Clear times for Week Off, and keep empty times when manually marked Absent with no hours
  const finalInTime =
    effectiveStatus === 'Week Off' || (!cleanInTime && !cleanOutTime)
      ? ''
      : cleanInTime;
  const finalOutTime =
    effectiveStatus === 'Week Off' || (!cleanInTime && !cleanOutTime)
      ? ''
      : cleanOutTime;
  const finalMinutes = finalInTime && finalOutTime ? minutes : 0;

  const attendanceId = makeAttendanceDocId(employee.employeeId, date);
  const ref = doc(db, ATTENDANCE_COLLECTION, attendanceId);
  const path = `${ATTENDANCE_COLLECTION}/${attendanceId}`;
  const month = date.slice(0, 7);

  try {
    await runTransaction(db, async (tx) => {
      const existing = await tx.get(ref);
      const role: StaffRole = isValidStaffRole(employee.role) ? employee.role : DEFAULT_STAFF_ROLE;
      if (existing.exists()) {
        tx.update(ref, {
          employeeName: employee.name,
          role,
          department: employee.department,
          shift: employee.shift,
          status: effectiveStatus,
          inTime: finalInTime,
          outTime: finalOutTime,
          totalMinutes: finalMinutes,
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(ref, {
          employeeDocId: employee.employeeId,
          employeeId: employee.employeeId,
          employeeName: employee.name,
          role,
          department: employee.department,
          shift: employee.shift,
          date,
          month,
          status: effectiveStatus,
          inTime: finalInTime,
          outTime: finalOutTime,
          totalMinutes: finalMinutes,
          updatedBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });
    return { savedStatus: effectiveStatus, autoApplied };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteAttendanceRecord(employeeDocId: string, date: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Admin login is required to remove attendance records.');

  const attendanceId = makeAttendanceDocId(employeeDocId, date);
  const path = `${ATTENDANCE_COLLECTION}/${attendanceId}`;
  try {
    await deleteDoc(doc(db, ATTENDANCE_COLLECTION, attendanceId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchAdmins(): Promise<AdminUserRecord[]> {
  try {
    const q = query(collection(db, ADMINS_COLLECTION), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        uid: String(data.uid ?? d.id),
        label: String(data.label ?? ''),
        createdBy: String(data.createdBy ?? ''),
        createdAt: (data.createdAt as Timestamp) ?? null,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, ADMINS_COLLECTION);
  }
}

export async function addAdminUser(targetUid: string, label: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Admin login required.');
  const cleanUid = targetUid.trim();
  const cleanLabel = label.trim();
  if (!cleanUid || cleanUid.length > FIELD_LIMITS.uidMax || !FIELD_LIMITS.uidPattern.test(cleanUid)) {
    throw new Error('Enter a valid Firebase User ID (letters, numbers, hyphens, underscores).');
  }
  if (!cleanLabel || cleanLabel.length > FIELD_LIMITS.adminLabelMax) {
    throw new Error(`Label must be between 1 and ${FIELD_LIMITS.adminLabelMax} characters.`);
  }
  const path = `${ADMINS_COLLECTION}/${cleanUid}`;
  try {
    await setDoc(doc(db, ADMINS_COLLECTION, cleanUid), {
      uid: cleanUid,
      label: cleanLabel,
      createdBy: uid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeAdminUser(targetUid: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Admin login required.');
  const path = `${ADMINS_COLLECTION}/${targetUid}`;
  try {
    await deleteDoc(doc(db, ADMINS_COLLECTION, targetUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
