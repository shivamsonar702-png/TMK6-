import { createUserWithEmailAndPassword, signOut } from 'firebase/auth';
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
import { httpsCallable } from 'firebase/functions';
import {
  AdminSettingsDoc,
  AttendanceDoc,
  AuditLogDoc,
  EmployeeDoc,
  EmployeeFormData,
  EmployeeQueryDoc,
  LeaveRequestDoc,
  LeaveStatus,
  LIMITS,
  PORTAL_NAME,
  PortalAttendanceStatus,
  PRIMARY_ADMIN_EMAIL,
  QrAttendanceConfigDoc,
  QueryCategory,
  QueryStatus,
  ShiftDoc,
  ShiftScheduleDoc,
  UserAccount,
  UserRole,
  WEEKOFF_SHIFT_ID,
} from '../types/workforce';
import { auth, db, functions, getSecondaryAuth, handleFirestoreError, OperationType } from './firebase';
import { generateQrSecret, QR_CONFIG_DOC_ID, QR_SLOT_SECONDS } from './qrAttendance';
import {
  buildEmployeeRenumberPlan,
  calculatePunchMinutes,
  calculatePunchStatus,
  DEFAULT_SHIFTS_SEED,
  getCurrentTimeHHMM,
  getTodayIso,
  INITIAL_EMPLOYEES_SEED,
  makeShiftScheduleDocId,
  makeUniqueAttendanceDocId,
  mobileToAuthEmail,
  normalizeAttendanceStatus,
  normalizeMobile,
  shiftCrossesMidnight,
  validateEmployeeQueryInput,
  validateLeaveDateRange,
  validateMobilePasswordProvisionInput,
  validateUserAccountInput,
} from './workforce';

const COL = {
  users: 'users',
  admins: 'admins',
  shifts: 'shifts',
  employees: 'employees',
  attendance: 'attendance',
  leaves: 'leave_requests',
  schedules: 'shift_schedules',
  queries: 'employee_queries',
  qrAttendance: 'qr_attendance',
  audit: 'audit_logs',
  settings: 'admin_settings',
} as const;

// ---------------------------------------------------------------------------
// Cloud Function wrappers (require deploying /functions to the user's project)
// ---------------------------------------------------------------------------

export async function resolveLoginEmail(identifier: string, portal: 'admin' | 'employee'): Promise<string> {
  const trimmed = identifier.trim();
  if (trimmed.includes('@')) {
    return trimmed.toLowerCase();
  }

  const cleanMobile = portal === 'employee' ? normalizeMobile(trimmed) : '';
  const isMobile = portal === 'employee' && LIMITS.mobilePattern.test(cleanMobile);

  try {
    const fn = httpsCallable<{ identifier: string; portal: 'admin' | 'employee' }, { email: string }>(
      functions,
      'resolveLoginIdentifier',
    );
    const res = await fn({ identifier: isMobile ? cleanMobile : trimmed, portal });
    return res.data.email;
  } catch (err) {
    // When Cloud Functions are not deployed yet, fall back directly to the
    // deterministic mobile-based Firebase Auth email so online mobile login still works.
    if (isMobile) {
      const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
      const msg = err instanceof Error ? err.message : String(err);
      const isFunctionUnavailable =
        code.includes('not-found') ||
        code.includes('internal') ||
        code.includes('unavailable') ||
        msg.includes('CORS') ||
        msg.includes('Failed to fetch') ||
        msg.includes('functions/not-found');
      if (isFunctionUnavailable && !msg.includes('No active employee')) {
        return mobileToAuthEmail(cleanMobile);
      }
    }
    throw err;
  }
}

export async function provisionEmployeeLoginViaFunction(params: {
  employeeId: string;
  email: string;
  password: string;
  role: UserRole;
}): Promise<{ uid: string; email: string; employeeId: string; role: UserRole }> {
  const fn = httpsCallable<
    typeof params,
    { uid: string; email: string; employeeId: string; role: UserRole }
  >(functions, 'createEmployeeAccount');
  const res = await fn(params);
  return res.data;
}

export async function setUserRoleViaFunction(targetUid: string, role: UserRole): Promise<void> {
  const fn = httpsCallable<{ targetUid: string; role: UserRole }, { targetUid: string; role: UserRole }>(
    functions,
    'setUserRole',
  );
  await fn({ targetUid, role });
}

export async function setEmployeePasswordViaFunction(params: {
  uid?: string;
  employeeId?: string;
  mobile?: string;
  password: string;
}): Promise<{ uid: string }> {
  const fn = httpsCallable<typeof params, { uid: string }>(
    functions,
    'adminSetEmployeePassword',
  );
  const res = await fn(params);
  return res.data;
}

function isCloudFunctionUnavailableError(err: unknown): boolean {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  const msg = err instanceof Error ? err.message : String(err);
  return (
    code.includes('not-found') ||
    code.includes('internal') ||
    code.includes('unavailable') ||
    msg.includes('CORS') ||
    msg.includes('Failed to fetch') ||
    msg.includes('functions/not-found')
  );
}

/**
 * Provisions a real Firebase Authentication login for an employee using their
 * 10-digit mobile number (or optional email) and chosen password.
 *
 * Uses the createEmployeeAccount Cloud Function when deployed; otherwise falls
 * back to an isolated in-memory secondary Firebase Auth instance so the admin
 * stays signed in and NO plaintext passwords are ever stored in Firestore.
 */
export async function provisionEmployeeLogin(params: {
  employeeId: string;
  displayName: string;
  mobile: string;
  email?: string;
  password: string;
  role: UserRole;
  active?: boolean;
}): Promise<{ uid: string; email: string; employeeId: string; role: UserRole; viaFallback: boolean }> {
  const adminUser = auth.currentUser;
  if (!adminUser) throw new Error('Admin login is required.');

  const validationError = validateMobilePasswordProvisionInput({
    displayName: params.displayName,
    mobile: params.mobile,
    email: params.email,
    employeeId: params.employeeId,
    password: params.password,
  });
  if (validationError) {
    throw new Error(validationError);
  }

  const cleanEmployeeId = params.employeeId.trim().toUpperCase();
  const cleanMobile = params.mobile.trim() ? normalizeMobile(params.mobile) : '';
  const optionalEmail = (params.email ?? '').trim().toLowerCase();
  const authEmail = optionalEmail || mobileToAuthEmail(cleanMobile);
  const isActive = params.active !== false;

  if (!authEmail) {
    throw new Error('Provide a valid 10-digit mobile number or optional email address.');
  }

  // Try trusted Cloud Function first when employee exists in roster
  if (cleanEmployeeId) {
    try {
      const fnRes = await provisionEmployeeLoginViaFunction({
        employeeId: cleanEmployeeId,
        email: authEmail,
        password: params.password,
        role: params.role,
      });
      return { ...fnRes, viaFallback: false };
    } catch (err) {
      if (!isCloudFunctionUnavailableError(err)) {
        throw err;
      }
    }
  }

  // Fallback: create real Firebase Auth user in isolated secondary app instance
  const secondaryAuth = await getSecondaryAuth();
  let newUid = '';
  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, authEmail, params.password);
    newUid = cred.user.uid;
  } finally {
    await signOut(secondaryAuth).catch(() => undefined);
  }

  const now = serverTimestamp();
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, COL.users, newUid), {
      uid: newUid,
      email: authEmail,
      displayName: params.displayName.trim(),
      mobile: cleanMobile,
      role: params.role,
      adminId: params.role === 'admin' ? cleanEmployeeId : '',
      employeeId: cleanEmployeeId,
      active: isActive,
      createdBy: adminUser.uid,
      createdAt: now,
      updatedAt: now,
    });

    if (cleanEmployeeId) {
      const empRef = doc(db, COL.employees, cleanEmployeeId);
      const empSnap = await getDoc(empRef);
      if (empSnap.exists()) {
        batch.update(empRef, {
          authUid: newUid,
          mobile: cleanMobile || String(empSnap.data().mobile || ''),
          email: optionalEmail || String(empSnap.data().email || ''),
          updatedBy: adminUser.uid,
          updatedAt: now,
        });
      }
    }

    await batch.commit();

    // Backfill employeeUid on existing attendance & shift schedule docs so employee sees history immediately
    if (cleanEmployeeId) {
      const [attSnap, schedSnap] = await Promise.all([
        getDocs(query(collection(db, COL.attendance), where('employeeId', '==', cleanEmployeeId), limit(450))),
        getDocs(query(collection(db, COL.schedules), where('employeeId', '==', cleanEmployeeId), limit(450))),
      ]);
      if (!attSnap.empty) {
        const attBatch = writeBatch(db);
        attSnap.docs.forEach((docSnap) => {
          attBatch.update(docSnap.ref, {
            employeeUid: newUid,
            markedBy: adminUser.uid,
            markedByEmail: adminUser.email || '',
            updatedAt: serverTimestamp(),
          });
        });
        await attBatch.commit();
      }
      if (!schedSnap.empty) {
        const schedBatch = writeBatch(db);
        schedSnap.docs.forEach((docSnap) => {
          schedBatch.update(docSnap.ref, {
            employeeUid: newUid,
            assignedBy: adminUser.uid,
            updatedAt: serverTimestamp(),
          });
        });
        await schedBatch.commit();
      }
    }

    await logAuditEvent({
      action: 'PROVISION_ACCOUNT',
      targetType: 'user',
      targetId: newUid,
      summary: `Created ${params.role} login for ${cleanEmployeeId || params.displayName.trim()} (${cleanMobile || optionalEmail})`,
    });

    return {
      uid: newUid,
      email: authEmail,
      employeeId: cleanEmployeeId,
      role: params.role,
      viaFallback: true,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COL.users}/${newUid}`);
  }
}

export async function setEmployeeStatusViaFunction(employeeId: string, active: boolean): Promise<void> {
  const fn = httpsCallable<{ employeeId: string; active: boolean }, { employeeId: string; active: boolean }>(
    functions,
    'setEmployeeActiveStatus',
  );
  await fn({ employeeId, active });
}

// ---------------------------------------------------------------------------
// Role resolution (server-authoritative via Firestore reads)
// ---------------------------------------------------------------------------

export interface ResolvedSessionRole {
  role: UserRole | null;
  active: boolean;
  userDoc: UserAccount | null;
  employeeDoc: EmployeeDoc | null;
  isPrimaryAdmin: boolean;
}

export async function resolveSessionRole(uid: string): Promise<ResolvedSessionRole> {
  const currentUser = auth.currentUser;
  const isPrimaryAdmin = Boolean(
    currentUser?.emailVerified &&
      currentUser.email?.toLowerCase() === PRIMARY_ADMIN_EMAIL.toLowerCase(),
  );

  let userDoc: UserAccount | null = null;
  try {
    const uSnap = await getDoc(doc(db, COL.users, uid));
    if (uSnap.exists()) {
      userDoc = mapUserDoc(uSnap.id, uSnap.data());
    }
  } catch {
    // User doc may not exist for initial primary admin before bootstrap
  }

  let isBootstrapAdmin = false;
  if (!isPrimaryAdmin && currentUser?.emailVerified) {
    try {
      const aSnap = await getDoc(doc(db, COL.admins, uid));
      isBootstrapAdmin = aSnap.exists();
    } catch {
      isBootstrapAdmin = false;
    }
  }

  if (isPrimaryAdmin || isBootstrapAdmin || (userDoc?.role === 'admin' && userDoc.active)) {
    return {
      role: 'admin',
      active: true,
      userDoc,
      employeeDoc: null,
      isPrimaryAdmin,
    };
  }

  if (userDoc?.role === 'employee') {
    if (!userDoc.active) {
      return { role: 'employee', active: false, userDoc, employeeDoc: null, isPrimaryAdmin: false };
    }
    let employeeDoc: EmployeeDoc | null = null;
    if (userDoc.employeeId) {
      try {
        const eSnap = await getDoc(doc(db, COL.employees, userDoc.employeeId));
        if (eSnap.exists()) {
          employeeDoc = mapEmployeeDoc(eSnap.id, eSnap.data());
        }
      } catch {
        employeeDoc = null;
      }
    }
    return {
      role: 'employee',
      active: employeeDoc ? employeeDoc.status === 'active' : userDoc.active,
      userDoc,
      employeeDoc,
      isPrimaryAdmin: false,
    };
  }

  return { role: null, active: false, userDoc, employeeDoc: null, isPrimaryAdmin: false };
}

// ---------------------------------------------------------------------------
// Audit logging (immutable append-only)
// ---------------------------------------------------------------------------

export async function logAuditEvent(params: {
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const ref = doc(collection(db, COL.audit));
  const path = `${COL.audit}/${ref.id}`;
  try {
    await setDoc(ref, {
      logId: ref.id,
      action: params.action.slice(0, 60),
      targetType: params.targetType.slice(0, 40),
      targetId: params.targetId.slice(0, 128),
      summary: params.summary.slice(0, LIMITS.summaryMax),
      actorUid: user.uid,
      actorEmail: user.email || '',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchAuditLogs(pageSize: number = 100): Promise<AuditLogDoc[]> {
  try {
    const q = query(collection(db, COL.audit), limit(pageSize));
    const snap = await getDocs(q);
    const rows = snap.docs.map((d) => mapAuditDoc(d.id, d.data()));
    rows.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
    return rows;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COL.audit);
  }
}

// ---------------------------------------------------------------------------
// Document mappers
// ---------------------------------------------------------------------------

function mapUserDoc(id: string, data: Record<string, unknown>): UserAccount {
  return {
    uid: String(data.uid ?? id),
    email: String(data.email ?? ''),
    displayName: String(data.displayName ?? ''),
    mobile: String(data.mobile ?? ''),
    role: data.role === 'admin' ? 'admin' : 'employee',
    adminId: typeof data.adminId === 'string' ? data.adminId : '',
    employeeId: String(data.employeeId ?? ''),
    active: Boolean(data.active),
    createdBy: String(data.createdBy ?? ''),
    createdAt: (data.createdAt as Timestamp) ?? null,
    updatedAt: (data.updatedAt as Timestamp) ?? null,
  };
}

function mapShiftDoc(id: string, data: Record<string, unknown>): ShiftDoc {
  return {
    shiftId: String(data.shiftId ?? id),
    name: String(data.name ?? ''),
    startTime: String(data.startTime ?? '09:00'),
    endTime: String(data.endTime ?? '18:00'),
    crossesMidnight: Boolean(data.crossesMidnight),
    active: data.active !== false,
    createdBy: String(data.createdBy ?? ''),
    createdAt: (data.createdAt as Timestamp) ?? null,
    updatedAt: (data.updatedAt as Timestamp) ?? null,
  };
}

function mapEmployeeDoc(id: string, data: Record<string, unknown>): EmployeeDoc {
  return {
    employeeId: String(data.employeeId ?? id),
    name: String(data.name ?? ''),
    mobile: String(data.mobile ?? data.phone ?? ''),
    email: String(data.email ?? ''),
    designation: String(data.designation ?? data.role ?? 'Shift Incharge'),
    shiftId: String(data.shiftId ?? 'SHIFT_DAY'),
    shiftName: String(data.shiftName ?? data.shift ?? 'Day'),
    joiningDate: String(data.joiningDate ?? getTodayIso()),
    status: data.status === 'inactive' ? 'inactive' : 'active',
    authUid: String(data.authUid ?? ''),
    createdBy: String(data.createdBy ?? ''),
    updatedBy: String(data.updatedBy ?? ''),
    createdAt: (data.createdAt as Timestamp) ?? null,
    updatedAt: (data.updatedAt as Timestamp) ?? null,
  };
}

function mapAttendanceDoc(id: string, data: Record<string, unknown>): AttendanceDoc {
  return {
    id,
    employeeId: String(data.employeeId ?? data.employeeDocId ?? ''),
    employeeUid: String(data.employeeUid ?? ''),
    employeeName: String(data.employeeName ?? ''),
    designation: String(data.designation ?? data.role ?? 'Shift Incharge'),
    date: String(data.date ?? ''),
    month: String(data.month ?? ''),
    status: normalizeAttendanceStatus(data.status),
    shiftId: String(data.shiftId ?? 'SHIFT_DAY'),
    shiftName: String(data.shiftName ?? data.shift ?? 'Day'),
    markedBy: String(data.markedBy ?? data.updatedBy ?? ''),
    markedByEmail: String(data.markedByEmail ?? ''),
    punchInTime: typeof data.punchInTime === 'string' ? data.punchInTime : '',
    punchOutTime: typeof data.punchOutTime === 'string' ? data.punchOutTime : '',
    workedMinutes: typeof data.workedMinutes === 'number' ? data.workedMinutes : 0,
    createdAt: (data.createdAt as Timestamp) ?? null,
    updatedAt: (data.updatedAt as Timestamp) ?? null,
  };
}

function mapLeaveDoc(id: string, data: Record<string, unknown>): LeaveRequestDoc {
  const status: LeaveStatus =
    data.status === 'Approved' || data.status === 'Rejected' ? data.status : 'Pending';
  return {
    requestId: String(data.requestId ?? id),
    employeeId: String(data.employeeId ?? ''),
    employeeUid: String(data.employeeUid ?? ''),
    employeeName: String(data.employeeName ?? ''),
    startDate: String(data.startDate ?? ''),
    endDate: String(data.endDate ?? ''),
    reason: String(data.reason ?? ''),
    status,
    adminNote: String(data.adminNote ?? ''),
    reviewedBy: String(data.reviewedBy ?? ''),
    reviewedAt: (data.reviewedAt as Timestamp) ?? null,
    createdAt: (data.createdAt as Timestamp) ?? null,
    updatedAt: (data.updatedAt as Timestamp) ?? null,
  };
}

function mapAuditDoc(id: string, data: Record<string, unknown>): AuditLogDoc {
  return {
    logId: String(data.logId ?? id),
    action: String(data.action ?? ''),
    targetType: String(data.targetType ?? ''),
    targetId: String(data.targetId ?? ''),
    summary: String(data.summary ?? ''),
    actorUid: String(data.actorUid ?? ''),
    actorEmail: String(data.actorEmail ?? ''),
    createdAt: (data.createdAt as Timestamp) ?? null,
  };
}

function mapSettingsDoc(data: Record<string, unknown>): AdminSettingsDoc {
  return {
    portalName: String(data.portalName ?? PORTAL_NAME),
    facilityCode: String(data.facilityCode ?? 'TMK6'),
    defaultShiftId: String(data.defaultShiftId ?? 'SHIFT_DAY'),
    companyAddress: String(data.companyAddress ?? ''),
    weekoffPolicy: String(data.weekoffPolicy ?? '1 rotational weekoff per week'),
    updatedBy: String(data.updatedBy ?? ''),
    updatedAt: (data.updatedAt as Timestamp) ?? null,
  };
}

function mapShiftScheduleDoc(id: string, data: Record<string, unknown>): ShiftScheduleDoc {
  return {
    scheduleId: String(data.scheduleId ?? id),
    employeeId: String(data.employeeId ?? ''),
    employeeUid: String(data.employeeUid ?? ''),
    employeeName: String(data.employeeName ?? ''),
    date: String(data.date ?? ''),
    shiftId: String(data.shiftId ?? ''),
    shiftName: String(data.shiftName ?? ''),
    startTime: typeof data.startTime === 'string' ? data.startTime : '',
    endTime: typeof data.endTime === 'string' ? data.endTime : '',
    assignedBy: String(data.assignedBy ?? ''),
    createdAt: (data.createdAt as Timestamp) ?? null,
    updatedAt: (data.updatedAt as Timestamp) ?? null,
  };
}

function mapEmployeeQueryDoc(id: string, data: Record<string, unknown>): EmployeeQueryDoc {
  const status: QueryStatus =
    data.status === 'In Progress' || data.status === 'Resolved' ? data.status : 'Open';
  return {
    queryId: String(data.queryId ?? id),
    employeeId: String(data.employeeId ?? ''),
    employeeUid: String(data.employeeUid ?? ''),
    employeeName: String(data.employeeName ?? ''),
    employeeMobile: String(data.employeeMobile ?? ''),
    category: (data.category as QueryCategory) || 'Other',
    subject: String(data.subject ?? ''),
    message: String(data.message ?? ''),
    status,
    adminReply: String(data.adminReply ?? ''),
    repliedBy: String(data.repliedBy ?? ''),
    repliedAt: (data.repliedAt as Timestamp) ?? null,
    createdAt: (data.createdAt as Timestamp) ?? null,
    updatedAt: (data.updatedAt as Timestamp) ?? null,
  };
}

// ---------------------------------------------------------------------------
// Explicit 1-click initial TMK6 seed (never called automatically on mount)
// ---------------------------------------------------------------------------

export interface SeedInitialResult {
  shiftsAdded: number;
  employeesAdded: number;
  settingsAdded: number;
}

export async function seedInitialTMK6Data(): Promise<SeedInitialResult> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin login is required.');

  const settingsRef = doc(db, COL.settings, 'general');

  const [shiftSnaps, empSnaps, settingsSnap] = await Promise.all([
    Promise.all(DEFAULT_SHIFTS_SEED.map((shift) => getDoc(doc(db, COL.shifts, shift.shiftId)))),
    Promise.all(
      INITIAL_EMPLOYEES_SEED.map((emp) => getDoc(doc(db, COL.employees, emp.employeeId))),
    ),
    getDoc(settingsRef),
  ]);

  const batch = writeBatch(db);
  const now = serverTimestamp();
  let shiftsAdded = 0;
  let employeesAdded = 0;
  let settingsAdded = 0;
  const createdPaths: string[] = [];

  DEFAULT_SHIFTS_SEED.forEach((shift, idx) => {
    if (shiftSnaps[idx].exists()) return;
    batch.set(doc(db, COL.shifts, shift.shiftId), {
      ...shift,
      createdBy: user.uid,
      createdAt: now,
      updatedAt: now,
    });
    shiftsAdded += 1;
    createdPaths.push(`${COL.shifts}/${shift.shiftId}`);
  });

  INITIAL_EMPLOYEES_SEED.forEach((emp, idx) => {
    if (empSnaps[idx].exists()) return;
    batch.set(doc(db, COL.employees, emp.employeeId), {
      employeeId: emp.employeeId,
      name: emp.name,
      mobile: emp.mobile,
      email: emp.email,
      designation: emp.designation,
      shiftId: emp.shiftId,
      shiftName: emp.shiftName,
      joiningDate: getTodayIso(),
      status: 'active',
      authUid: emp.email.toLowerCase() === PRIMARY_ADMIN_EMAIL.toLowerCase() ? user.uid : '',
      createdBy: user.uid,
      updatedBy: user.uid,
      createdAt: now,
      updatedAt: now,
    });
    employeesAdded += 1;
    createdPaths.push(`${COL.employees}/${emp.employeeId}`);
  });

  if (!settingsSnap.exists()) {
    batch.set(settingsRef, {
      portalName: PORTAL_NAME,
      facilityCode: 'TMK6',
      defaultShiftId: 'SHIFT_DAY',
      companyAddress: 'Amazon Now Fulfillment Hub – TMK6',
      weekoffPolicy: '1 rotational weekoff per 7 days',
      updatedBy: user.uid,
      updatedAt: now,
    });
    settingsAdded += 1;
    createdPaths.push(`${COL.settings}/general`);
  }

  if (shiftsAdded === 0 && employeesAdded === 0 && settingsAdded === 0) {
    return { shiftsAdded: 0, employeesAdded: 0, settingsAdded: 0 };
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      createdPaths.length > 0 ? createdPaths.join(',') : 'seed_initial_data',
    );
  }

  await logAuditEvent({
    action: 'SEED_INITIAL_DATA',
    targetType: 'system',
    targetId: 'TMK6',
    summary: `Seeded ${shiftsAdded} shift(s), ${employeesAdded} employee(s), and ${settingsAdded} settings doc(s).`,
  });

  return { shiftsAdded, employeesAdded, settingsAdded };
}

// ---------------------------------------------------------------------------
// Shifts
// ---------------------------------------------------------------------------

export function subscribeShifts(
  onData: (shifts: ShiftDoc[]) => void,
  onError: (err: Error) => void,
): () => void {
  const q = query(collection(db, COL.shifts), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs.map((d) => mapShiftDoc(d.id, d.data()));
      rows.sort((a, b) => a.startTime.localeCompare(b.startTime));
      onData(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, COL.shifts);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    },
  );
}

export async function saveShift(params: {
  shiftId: string;
  name: string;
  startTime: string;
  endTime: string;
  active: boolean;
  isNew: boolean;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin login required.');
  const shiftId = params.shiftId.trim().toUpperCase().replace(/\s+/g, '_');
  if (!LIMITS.empIdPattern.test(shiftId) || shiftId.length > LIMITS.empIdMax) {
    throw new Error('Shift ID must use letters, numbers, hyphens, or underscores.');
  }
  const name = params.name.trim();
  if (!name || name.length > LIMITS.shiftNameMax) {
    throw new Error(`Shift name must be 1 to ${LIMITS.shiftNameMax} characters.`);
  }
  if (!LIMITS.timePattern.test(params.startTime) || !LIMITS.timePattern.test(params.endTime)) {
    throw new Error('Times must be valid 24-hour HH:MM values.');
  }

  const ref = doc(db, COL.shifts, shiftId);
  const path = `${COL.shifts}/${shiftId}`;
  const crosses = shiftCrossesMidnight(params.startTime, params.endTime);

  try {
    if (params.isNew) {
      await setDoc(ref, {
        shiftId,
        name,
        startTime: params.startTime,
        endTime: params.endTime,
        crossesMidnight: crosses,
        active: params.active,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        name,
        startTime: params.startTime,
        endTime: params.endTime,
        crossesMidnight: crosses,
        active: params.active,
        updatedAt: serverTimestamp(),
      });
    }
    await logAuditEvent({
      action: params.isNew ? 'CREATE_SHIFT' : 'UPDATE_SHIFT',
      targetType: 'shift',
      targetId: shiftId,
      summary: `${params.isNew ? 'Created' : 'Updated'} shift ${name} (${params.startTime}–${params.endTime})`,
    });
  } catch (error) {
    handleFirestoreError(error, params.isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteShift(shiftId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, COL.shifts, shiftId));
    await logAuditEvent({
      action: 'DELETE_SHIFT',
      targetType: 'shift',
      targetId: shiftId,
      summary: `Deleted shift ${shiftId}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COL.shifts}/${shiftId}`);
  }
}

// ---------------------------------------------------------------------------
// Employees
// ---------------------------------------------------------------------------

export function subscribeEmployees(
  onData: (employees: EmployeeDoc[]) => void,
  onError: (err: Error) => void,
): () => void {
  const q = query(collection(db, COL.employees), limit(500));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs.map((d) => mapEmployeeDoc(d.id, d.data()));
      rows.sort((a, b) => a.employeeId.localeCompare(b.employeeId, undefined, { numeric: true }));
      onData(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, COL.employees);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    },
  );
}

export async function createEmployeeDoc(form: EmployeeFormData): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin login required.');
  const employeeId = form.employeeId.trim().toUpperCase();
  const mobile = form.mobile.trim() ? normalizeMobile(form.mobile) : '';
  const email = form.email.trim().toLowerCase();

  if (!LIMITS.empIdPattern.test(employeeId)) throw new Error('Invalid Employee ID.');
  if (!form.name.trim()) throw new Error('Full name is required.');
  if (mobile && !LIMITS.mobilePattern.test(mobile)) throw new Error('Mobile must be 10 digits.');
  if (!LIMITS.datePattern.test(form.joiningDate)) throw new Error('Select a valid joining date.');

  const ref = doc(db, COL.employees, employeeId);
  const path = `${COL.employees}/${employeeId}`;

  try {
    await runTransaction(db, async (tx) => {
      const existing = await tx.get(ref);
      if (existing.exists()) {
        throw new Error(`Employee ID ${employeeId} already exists.`);
      }
      tx.set(ref, {
        employeeId,
        name: form.name.trim(),
        mobile,
        email,
        designation: form.designation.trim() || 'Shift Incharge',
        shiftId: form.shiftId.trim() || 'SHIFT_DAY',
        shiftName: form.shiftName.trim() || 'Day',
        joiningDate: form.joiningDate,
        status: form.status,
        authUid: '',
        createdBy: user.uid,
        updatedBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    await logAuditEvent({
      action: 'CREATE_EMPLOYEE',
      targetType: 'employee',
      targetId: employeeId,
      summary: `Added employee ${employeeId} – ${form.name.trim()} (${form.designation.trim()})`,
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('already exists')) throw error;
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateEmployeeDoc(
  employeeId: string,
  updates: Omit<EmployeeFormData, 'employeeId'>,
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin login required.');
  const mobile = updates.mobile.trim() ? normalizeMobile(updates.mobile) : '';
  const email = updates.email.trim().toLowerCase();
  if (!updates.name.trim()) throw new Error('Full name is required.');
  if (mobile && !LIMITS.mobilePattern.test(mobile)) throw new Error('Mobile must be 10 digits.');
  if (!LIMITS.datePattern.test(updates.joiningDate)) throw new Error('Select a valid joining date.');

  const ref = doc(db, COL.employees, employeeId);
  const path = `${COL.employees}/${employeeId}`;

  try {
    const existingSnap = await getDoc(ref);
    const existingAuthUid = existingSnap.exists() ? String(existingSnap.data().authUid || '') : '';

    const batch = writeBatch(db);
    batch.update(ref, {
      name: updates.name.trim(),
      mobile,
      email,
      designation: updates.designation.trim(),
      shiftId: updates.shiftId.trim(),
      shiftName: updates.shiftName.trim(),
      joiningDate: updates.joiningDate,
      status: updates.status,
      updatedBy: user.uid,
      updatedAt: serverTimestamp(),
    });

    // Keep linked /users/{uid} displayName, mobile, active, and optional real email in sync
    if (existingAuthUid) {
      const userRef = doc(db, COL.users, existingAuthUid);
      const userSnap = await getDoc(userRef);
      if (userSnap.exists()) {
        const userUpdates: Record<string, unknown> = {
          displayName: updates.name.trim(),
          mobile,
          active: updates.status === 'active',
          updatedAt: serverTimestamp(),
        };
        if (email) {
          userUpdates.email = email;
        }
        batch.update(userRef, userUpdates);
      }
    }

    await batch.commit();
    await logAuditEvent({
      action: 'UPDATE_EMPLOYEE',
      targetType: 'employee',
      targetId: employeeId,
      summary: `Updated employee ${employeeId} – ${updates.name.trim()} (${updates.designation.trim()}, ${updates.status})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteEmployeeDoc(params: {
  employee: EmployeeDoc;
  deleteUserLink: boolean;
  deleteHistory: boolean;
}): Promise<{ attendanceDeleted: number; leavesDeleted: number; usersDeleted: number }> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin login required.');
  const { employee, deleteUserLink, deleteHistory } = params;
  const employeeId = employee.employeeId;
  const path = `${COL.employees}/${employeeId}`;

  try {
    const deleteOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    let attendanceDeleted = 0;
    let leavesDeleted = 0;
    let usersDeleted = 0;

    if (deleteHistory) {
      const attSnap = await getDocs(
        query(collection(db, COL.attendance), where('employeeId', '==', employeeId), limit(1000)),
      );
      attSnap.docs.forEach((d) => {
        deleteOps.push((batch) => batch.delete(d.ref));
        attendanceDeleted += 1;
      });

      const leaveSnap = await getDocs(
        query(collection(db, COL.leaves), where('employeeId', '==', employeeId), limit(500)),
      );
      leaveSnap.docs.forEach((d) => {
        deleteOps.push((batch) => batch.delete(d.ref));
        leavesDeleted += 1;
      });
    }

    if (deleteUserLink) {
      const seenUids = new Set<string>();
      if (employee.authUid) {
        seenUids.add(employee.authUid);
      }
      const userSnap = await getDocs(
        query(collection(db, COL.users), where('employeeId', '==', employeeId), limit(50)),
      );
      userSnap.docs.forEach((d) => seenUids.add(d.id));

      for (const uid of seenUids) {
        // Never allow deleting the currently signed-in admin's own user document
        if (uid === user.uid) continue;
        deleteOps.push((batch) => batch.delete(doc(db, COL.users, uid)));
        usersDeleted += 1;
      }
    }

    deleteOps.push((batch) => batch.delete(doc(db, COL.employees, employeeId)));

    for (let i = 0; i < deleteOps.length; i += 400) {
      const batch = writeBatch(db);
      deleteOps.slice(i, i + 400).forEach((fn) => fn(batch));
      await batch.commit();
    }

    await logAuditEvent({
      action: 'DELETE_EMPLOYEE',
      targetType: 'employee',
      targetId: employeeId,
      summary: `Deleted employee ${employeeId} – ${employee.name} (history deleted: ${deleteHistory ? `${attendanceDeleted} att, ${leavesDeleted} leaves` : 'kept'}, user links removed: ${usersDeleted})`,
    });

    return { attendanceDeleted, leavesDeleted, usersDeleted };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function renumberAllEmployeesToSeries(employees: EmployeeDoc[]): Promise<{
  renamed: number;
  attendanceMoved: number;
  usersUpdated: number;
}> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin login required.');

  const plan = buildEmployeeRenumberPlan(employees);
  if (plan.length === 0) {
    return { renamed: 0, attendanceMoved: 0, usersUpdated: 0 };
  }

  try {
    // Read all dependent attendance and linked user docs before mutating anything
    const attendanceDocsByOldId = new Map<string, AttendanceDoc[]>();
    const userDocsByOldId = new Map<string, string[]>();

    for (const item of plan) {
      const attSnap = await getDocs(
        query(collection(db, COL.attendance), where('employeeId', '==', item.oldId), limit(1000)),
      );
      attendanceDocsByOldId.set(
        item.oldId,
        attSnap.docs.map((d) => mapAttendanceDoc(d.id, d.data())),
      );

      const userSnap = await getDocs(
        query(collection(db, COL.users), where('employeeId', '==', item.oldId), limit(50)),
      );
      userDocsByOldId.set(
        item.oldId,
        userSnap.docs.map((d) => d.id),
      );
    }

    const oldIdsSet = new Set(plan.map((p) => p.oldId));
    const collidingOldIds = new Set(
      plan.map((p) => p.newId).filter((newId) => oldIdsSet.has(newId)),
    );

    const commitOps = async (ops: Array<(batch: ReturnType<typeof writeBatch>) => void>) => {
      for (let i = 0; i < ops.length; i += 400) {
        const batch = writeBatch(db);
        ops.slice(i, i + 400).forEach((fn) => fn(batch));
        await batch.commit();
      }
    };

    // Phase 1: Delete any colliding old employee docs so Phase 2 is strictly a clean create
    if (collidingOldIds.size > 0) {
      await commitOps(
        Array.from(collidingOldIds).map(
          (oldId) => (batch) => batch.delete(doc(db, COL.employees, oldId)),
        ),
      );
    }

    // Phase 2: Create all new employee docs (01, 02, 03, ...) before moving attendance
    // so Firestore's exists(/employees/<newId>) rule passes on attendance create.
    await commitOps(
      plan.map(({ employee, newId }) => (batch) => {
        batch.set(doc(db, COL.employees, newId), {
          employeeId: newId,
          name: employee.name,
          mobile: employee.mobile,
          email: employee.email,
          designation: employee.designation,
          shiftId: employee.shiftId,
          shiftName: employee.shiftName,
          joiningDate: employee.joiningDate,
          status: employee.status,
          authUid: employee.authUid,
          createdBy: user.uid,
          updatedBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }),
    );

    // Phase 3: Re-key attendance records to <newId>_<YYYY-MM-DD> and delete old docs
    const attOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    let attendanceMoved = 0;
    for (const { employee, oldId, newId } of plan) {
      const records = attendanceDocsByOldId.get(oldId) ?? [];
      for (const rec of records) {
        const newDocId = makeUniqueAttendanceDocId(newId, rec.date);
        attOps.push((batch) => {
          batch.set(doc(db, COL.attendance, newDocId), {
            employeeId: newId,
            employeeUid: employee.authUid || rec.employeeUid,
            employeeName: employee.name,
            designation: employee.designation,
            date: rec.date,
            month: rec.date.slice(0, 7),
            status: rec.status,
            shiftId: rec.shiftId,
            shiftName: rec.shiftName,
            markedBy: user.uid,
            markedByEmail: user.email || '',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
        attOps.push((batch) => {
          batch.delete(doc(db, COL.attendance, rec.id));
        });
        attendanceMoved += 1;
      }
    }
    if (attOps.length > 0) {
      await commitOps(attOps);
    }

    // Phase 4: Update linked user accounts' employeeId field
    const userOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    let usersUpdated = 0;
    for (const { oldId, newId } of plan) {
      const uids = userDocsByOldId.get(oldId) ?? [];
      for (const uid of uids) {
        userOps.push((batch) => {
          batch.update(doc(db, COL.users, uid), {
            employeeId: newId,
            updatedAt: serverTimestamp(),
          });
        });
        usersUpdated += 1;
      }
    }
    if (userOps.length > 0) {
      await commitOps(userOps);
    }

    // Phase 5: Delete remaining non-colliding old employee docs
    const remainingOldIds = plan
      .map((p) => p.oldId)
      .filter((oldId) => !collidingOldIds.has(oldId));
    if (remainingOldIds.length > 0) {
      await commitOps(
        remainingOldIds.map((oldId) => (batch) => batch.delete(doc(db, COL.employees, oldId))),
      );
    }

    await logAuditEvent({
      action: 'RENUMBER_EMPLOYEES',
      targetType: 'employee',
      targetId: 'SERIES_01',
      summary: `Renumbered ${plan.length} employees to 01+ series (${attendanceMoved} attendance, ${usersUpdated} user links updated).`,
    });

    return { renamed: plan.length, attendanceMoved, usersUpdated };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, COL.employees);
  }
}

// ---------------------------------------------------------------------------
// Attendance (Admin + strict scoped Employee self-read)
// ---------------------------------------------------------------------------

export function subscribeDailyAttendance(
  date: string,
  onData: (map: Record<string, AttendanceDoc>) => void,
  onError: (err: Error) => void,
): () => void {
  const q = query(collection(db, COL.attendance), where('date', '==', date), limit(500));
  return onSnapshot(
    q,
    (snap) => {
      const map: Record<string, AttendanceDoc> = {};
      snap.docs.forEach((d) => {
        const rec = mapAttendanceDoc(d.id, d.data());
        map[rec.employeeId] = rec;
      });
      onData(map);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, COL.attendance);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    },
  );
}

export async function fetchAttendanceByMonth(month: string): Promise<AttendanceDoc[]> {
  if (!LIMITS.monthPattern.test(month)) throw new Error('Invalid month format.');
  try {
    const q = query(collection(db, COL.attendance), where('month', '==', month), limit(3000));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapAttendanceDoc(d.id, d.data()))
      .sort((a, b) => (a.date !== b.date ? b.date.localeCompare(a.date) : a.employeeId.localeCompare(b.employeeId, undefined, { numeric: true })));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COL.attendance);
  }
}

export async function fetchAttendanceByDateRange(startDate: string, endDate: string): Promise<AttendanceDoc[]> {
  if (!LIMITS.datePattern.test(startDate) || !LIMITS.datePattern.test(endDate)) {
    throw new Error('Select a valid date range.');
  }
  try {
    const q = query(
      collection(db, COL.attendance),
      where('date', '>=', startDate),
      where('date', '<=', endDate),
      limit(3000),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapAttendanceDoc(d.id, d.data()))
      .sort((a, b) => (a.date !== b.date ? b.date.localeCompare(a.date) : a.employeeId.localeCompare(b.employeeId, undefined, { numeric: true })));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COL.attendance);
  }
}

export async function fetchMyAttendance(employeeUid: string): Promise<AttendanceDoc[]> {
  try {
    const q = query(
      collection(db, COL.attendance),
      where('employeeUid', '==', employeeUid),
      limit(500),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapAttendanceDoc(d.id, d.data()))
      .sort((a, b) => b.date.localeCompare(a.date));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COL.attendance);
  }
}

export async function markAttendanceRecord(params: {
  employee: EmployeeDoc;
  date: string;
  status: PortalAttendanceStatus;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin login required.');
  const { employee, date, status } = params;
  const docId = makeUniqueAttendanceDocId(employee.employeeId, date);
  const ref = doc(db, COL.attendance, docId);
  const path = `${COL.attendance}/${docId}`;

  try {
    await runTransaction(db, async (tx) => {
      const existing = await tx.get(ref);
      if (existing.exists()) {
        tx.update(ref, {
          employeeUid: employee.authUid,
          employeeName: employee.name,
          designation: employee.designation,
          status,
          shiftId: employee.shiftId,
          shiftName: employee.shiftName,
          markedBy: user.uid,
          markedByEmail: user.email || '',
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(ref, {
          employeeId: employee.employeeId,
          employeeUid: employee.authUid,
          employeeName: employee.name,
          designation: employee.designation,
          date,
          month: date.slice(0, 7),
          status,
          shiftId: employee.shiftId,
          shiftName: employee.shiftName,
          markedBy: user.uid,
          markedByEmail: user.email || '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });
    await logAuditEvent({
      action: 'MARK_ATTENDANCE',
      targetType: 'attendance',
      targetId: docId,
      summary: `Marked ${employee.employeeId} (${employee.name}) as ${status} on ${date}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function bulkMarkAttendance(params: {
  employees: EmployeeDoc[];
  date: string;
  status: PortalAttendanceStatus;
}): Promise<number> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin login required.');
  const { employees, date, status } = params;
  if (employees.length === 0) return 0;

  try {
    const now = serverTimestamp();
    const chunks: EmployeeDoc[][] = [];
    for (let i = 0; i < employees.length; i += 500) {
      chunks.push(employees.slice(i, i + 500));
    }

    let count = 0;
    for (const chunk of chunks) {
      const batch = writeBatch(db);
      for (const emp of chunk) {
        const docId = makeUniqueAttendanceDocId(emp.employeeId, date);
        const ref = doc(db, COL.attendance, docId);
        batch.set(
          ref,
          {
            employeeId: emp.employeeId,
            employeeUid: emp.authUid,
            employeeName: emp.name,
            designation: emp.designation,
            date,
            month: date.slice(0, 7),
            status,
            shiftId: emp.shiftId,
            shiftName: emp.shiftName,
            markedBy: user.uid,
            markedByEmail: user.email || '',
            createdAt: now,
            updatedAt: now,
          },
          { merge: true },
        );
        count += 1;
      }
      await batch.commit();
    }

    await logAuditEvent({
      action: 'BULK_ATTENDANCE',
      targetType: 'attendance',
      targetId: date,
      summary: `Bulk marked ${count} employees as ${status} on ${date} (optimized batch)`,
    });
    return count;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, COL.attendance);
  }
}

export async function clearAttendanceRecord(employeeId: string, date: string): Promise<void> {
  const docId = makeUniqueAttendanceDocId(employeeId, date);
  try {
    await deleteDoc(doc(db, COL.attendance, docId));
    await logAuditEvent({
      action: 'CLEAR_ATTENDANCE',
      targetType: 'attendance',
      targetId: docId,
      summary: `Cleared attendance for ${employeeId} on ${date}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COL.attendance}/${docId}`);
  }
}

export async function employeePunchIn(params: {
  employee: EmployeeDoc;
  date?: string;
  time?: string;
  shiftId?: string;
  shiftName?: string;
}): Promise<{ date: string; time: string; alreadyPunchedIn: boolean }> {
  const user = auth.currentUser;
  if (!user) throw new Error('Employee login is required.');
  const { employee } = params;
  const date = params.date ?? getTodayIso();
  const time = params.time ?? getCurrentTimeHHMM();
  const effectiveShiftId = (params.shiftId || employee.shiftId || 'SHIFT_DAY').trim();
  const effectiveShiftName = (params.shiftName || employee.shiftName || 'Day').trim();
  const docId = makeUniqueAttendanceDocId(employee.employeeId, date);
  const ref = doc(db, COL.attendance, docId);
  const path = `${COL.attendance}/${docId}`;

  let alreadyPunchedIn = false;
  try {
    await runTransaction(db, async (tx) => {
      const existing = await tx.get(ref);
      if (existing.exists()) {
        const data = existing.data();
        if (typeof data.punchInTime === 'string' && data.punchInTime.length === 5) {
          alreadyPunchedIn = true;
          return;
        }
        tx.update(ref, {
          employeeUid: user.uid,
          punchInTime: time,
          punchOutTime: '',
          workedMinutes: 0,
          status: 'Absent',
          shiftId: effectiveShiftId,
          shiftName: effectiveShiftName,
          markedBy: user.uid,
          markedByEmail: user.email || '',
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(ref, {
          employeeId: employee.employeeId,
          employeeUid: user.uid,
          employeeName: (employee.name || user.displayName || 'Employee').trim().slice(0, LIMITS.nameMax),
          designation: (employee.designation || 'Employee').trim().slice(0, 80),
          date,
          month: date.slice(0, 7),
          status: 'Absent',
          shiftId: effectiveShiftId,
          shiftName: effectiveShiftName,
          markedBy: user.uid,
          markedByEmail: user.email || '',
          punchInTime: time,
          punchOutTime: '',
          workedMinutes: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });
    return { date, time, alreadyPunchedIn };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function employeePunchOut(params: {
  employee: EmployeeDoc;
  date?: string;
  time?: string;
}): Promise<{
  date: string;
  punchInTime: string;
  punchOutTime: string;
  workedMinutes: number;
  status: PortalAttendanceStatus;
}> {
  const user = auth.currentUser;
  if (!user) throw new Error('Employee login is required.');
  const { employee } = params;
  const date = params.date ?? getTodayIso();
  const time = params.time ?? getCurrentTimeHHMM();
  const docId = makeUniqueAttendanceDocId(employee.employeeId, date);
  const ref = doc(db, COL.attendance, docId);
  const path = `${COL.attendance}/${docId}`;

  let punchInTime = '';
  let workedMinutes = 0;
  let status: PortalAttendanceStatus = 'Absent';

  try {
    await runTransaction(db, async (tx) => {
      const existing = await tx.get(ref);
      if (!existing.exists()) {
        throw new Error('Please punch in first before punching out.');
      }
      const data = existing.data();
      punchInTime = typeof data.punchInTime === 'string' ? data.punchInTime : '';
      if (!punchInTime) {
        throw new Error('No punch-in time found for today. Please punch in first.');
      }
      workedMinutes = calculatePunchMinutes(punchInTime, time);
      status = calculatePunchStatus(workedMinutes);
      tx.update(ref, {
        employeeUid: user.uid,
        punchOutTime: time,
        workedMinutes,
        status,
        markedBy: user.uid,
        markedByEmail: user.email || '',
        updatedAt: serverTimestamp(),
      });
    });
    return { date, punchInTime, punchOutTime: time, workedMinutes, status };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('punch in first') || error.message.includes('No punch-in time'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// Leave Requests
// ---------------------------------------------------------------------------

export function subscribeAllLeaveRequests(
  onData: (rows: LeaveRequestDoc[]) => void,
  onError: (err: Error) => void,
): () => void {
  const q = query(collection(db, COL.leaves), limit(500));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs.map((d) => mapLeaveDoc(d.id, d.data()));
      rows.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      onData(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, COL.leaves);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    },
  );
}

export function subscribeMyLeaveRequests(
  employeeUid: string,
  onData: (rows: LeaveRequestDoc[]) => void,
  onError: (err: Error) => void,
): () => void {
  const q = query(collection(db, COL.leaves), where('employeeUid', '==', employeeUid), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs.map((d) => mapLeaveDoc(d.id, d.data()));
      rows.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      onData(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, COL.leaves);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    },
  );
}

export async function submitLeaveRequest(params: {
  employeeId: string;
  employeeName: string;
  startDate: string;
  endDate: string;
  reason: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Login required.');
  const err = validateLeaveDateRange(params.startDate, params.endDate, params.reason);
  if (err) throw new Error(err);

  const ref = doc(collection(db, COL.leaves));
  try {
    await setDoc(ref, {
      requestId: ref.id,
      employeeId: params.employeeId,
      employeeUid: user.uid,
      employeeName: params.employeeName,
      startDate: params.startDate,
      endDate: params.endDate,
      reason: params.reason.trim(),
      status: 'Pending',
      adminNote: '',
      reviewedBy: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${COL.leaves}/${ref.id}`);
  }
}

export async function reviewLeaveRequest(params: {
  requestId: string;
  employeeId: string;
  status: 'Approved' | 'Rejected';
  adminNote: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin login required.');
  const path = `${COL.leaves}/${params.requestId}`;
  try {
    await updateDoc(doc(db, COL.leaves, params.requestId), {
      status: params.status,
      adminNote: params.adminNote.trim().slice(0, LIMITS.adminNoteMax),
      reviewedBy: user.uid,
      reviewedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      action: params.status === 'Approved' ? 'APPROVE_LEAVE' : 'REJECT_LEAVE',
      targetType: 'leave_request',
      targetId: params.requestId,
      summary: `${params.status} leave request for ${params.employeeId}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// Day-wise Shift Schedules (Weekly Roster)
// ---------------------------------------------------------------------------

export function subscribeShiftSchedulesByRange(
  startDate: string,
  endDate: string,
  onData: (map: Record<string, ShiftScheduleDoc>) => void,
  onError: (err: Error) => void,
): () => void {
  const q = query(
    collection(db, COL.schedules),
    where('date', '>=', startDate),
    where('date', '<=', endDate),
    limit(2000),
  );
  return onSnapshot(
    q,
    (snap) => {
      const map: Record<string, ShiftScheduleDoc> = {};
      snap.docs.forEach((d) => {
        const docItem = mapShiftScheduleDoc(d.id, d.data());
        map[docItem.scheduleId] = docItem;
      });
      onData(map);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, COL.schedules);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    },
  );
}

export function subscribeMyShiftSchedules(
  employeeUid: string,
  onData: (map: Record<string, ShiftScheduleDoc>) => void,
  onError: (err: Error) => void,
): () => void {
  const q = query(
    collection(db, COL.schedules),
    where('employeeUid', '==', employeeUid),
    limit(200),
  );
  return onSnapshot(
    q,
    (snap) => {
      const map: Record<string, ShiftScheduleDoc> = {};
      snap.docs.forEach((d) => {
        const docItem = mapShiftScheduleDoc(d.id, d.data());
        map[docItem.scheduleId] = docItem;
      });
      onData(map);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, COL.schedules);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    },
  );
}

export async function assignEmployeeShiftForDay(params: {
  employee: EmployeeDoc;
  date: string;
  shift: ShiftDoc | 'WEEKOFF';
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin login required.');
  const { employee, date, shift } = params;
  if (!LIMITS.datePattern.test(date)) throw new Error('Select a valid date.');

  const scheduleId = makeShiftScheduleDocId(employee.employeeId, date);
  const ref = doc(db, COL.schedules, scheduleId);
  const path = `${COL.schedules}/${scheduleId}`;

  const shiftId = shift === 'WEEKOFF' ? WEEKOFF_SHIFT_ID : shift.shiftId;
  const shiftName = shift === 'WEEKOFF' ? 'Weekoff' : shift.name;
  const startTime = shift === 'WEEKOFF' ? '' : shift.startTime;
  const endTime = shift === 'WEEKOFF' ? '' : shift.endTime;

  try {
    await runTransaction(db, async (tx) => {
      const existing = await tx.get(ref);
      if (existing.exists()) {
        tx.update(ref, {
          employeeUid: employee.authUid,
          employeeName: employee.name,
          shiftId,
          shiftName,
          startTime,
          endTime,
          assignedBy: user.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(ref, {
          scheduleId,
          employeeId: employee.employeeId,
          employeeUid: employee.authUid,
          employeeName: employee.name,
          date,
          shiftId,
          shiftName,
          startTime,
          endTime,
          assignedBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });
    await logAuditEvent({
      action: 'ASSIGN_SHIFT_DAY',
      targetType: 'shift_schedule',
      targetId: scheduleId,
      summary: `Assigned ${shiftName} shift to ${employee.employeeId} (${employee.name}) on ${date}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function clearEmployeeShiftSchedule(employeeId: string, date: string): Promise<void> {
  const scheduleId = makeShiftScheduleDocId(employeeId, date);
  const path = `${COL.schedules}/${scheduleId}`;
  try {
    await deleteDoc(doc(db, COL.schedules, scheduleId));
    await logAuditEvent({
      action: 'RESET_SHIFT_DAY',
      targetType: 'shift_schedule',
      targetId: scheduleId,
      summary: `Reset ${employeeId} on ${date} back to default shift`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fillEmployeeWeekShift(params: {
  employee: EmployeeDoc;
  dates: string[];
  shift: ShiftDoc | 'WEEKOFF';
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin login required.');
  const { employee, dates, shift } = params;
  if (dates.length === 0) return;

  const shiftId = shift === 'WEEKOFF' ? WEEKOFF_SHIFT_ID : shift.shiftId;
  const shiftName = shift === 'WEEKOFF' ? 'Weekoff' : shift.name;
  const startTime = shift === 'WEEKOFF' ? '' : shift.startTime;
  const endTime = shift === 'WEEKOFF' ? '' : shift.endTime;

  try {
    const snaps = await Promise.all(
      dates.map((date) => getDoc(doc(db, COL.schedules, makeShiftScheduleDocId(employee.employeeId, date)))),
    );
    const batch = writeBatch(db);
    const now = serverTimestamp();

    dates.forEach((date, idx) => {
      const scheduleId = makeShiftScheduleDocId(employee.employeeId, date);
      const ref = doc(db, COL.schedules, scheduleId);
      if (snaps[idx].exists()) {
        batch.update(ref, {
          employeeUid: employee.authUid,
          employeeName: employee.name,
          shiftId,
          shiftName,
          startTime,
          endTime,
          assignedBy: user.uid,
          updatedAt: now,
        });
      } else {
        batch.set(ref, {
          scheduleId,
          employeeId: employee.employeeId,
          employeeUid: employee.authUid,
          employeeName: employee.name,
          date,
          shiftId,
          shiftName,
          startTime,
          endTime,
          assignedBy: user.uid,
          createdAt: now,
          updatedAt: now,
        });
      }
    });

    await batch.commit();
    await logAuditEvent({
      action: 'ASSIGN_SHIFT_WEEK',
      targetType: 'shift_schedule',
      targetId: `${employee.employeeId}_${dates[0]}`,
      summary: `Assigned ${shiftName} to ${employee.employeeId} (${employee.name}) for ${dates.length} days starting ${dates[0]}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, COL.schedules);
  }
}

// ---------------------------------------------------------------------------
// Employee Queries / Help Requests
// ---------------------------------------------------------------------------

export function subscribeAllEmployeeQueries(
  onData: (rows: EmployeeQueryDoc[]) => void,
  onError: (err: Error) => void,
): () => void {
  const q = query(collection(db, COL.queries), limit(500));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs.map((d) => mapEmployeeQueryDoc(d.id, d.data()));
      rows.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      onData(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, COL.queries);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    },
  );
}

export function subscribeMyEmployeeQueries(
  employeeUid: string,
  onData: (rows: EmployeeQueryDoc[]) => void,
  onError: (err: Error) => void,
): () => void {
  const q = query(
    collection(db, COL.queries),
    where('employeeUid', '==', employeeUid),
    limit(200),
  );
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs.map((d) => mapEmployeeQueryDoc(d.id, d.data()));
      rows.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      onData(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, COL.queries);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    },
  );
}

export async function submitEmployeeQuery(params: {
  employeeId: string;
  employeeName: string;
  employeeMobile: string;
  category: QueryCategory;
  subject: string;
  message: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Login required.');
  const err = validateEmployeeQueryInput(params);
  if (err) throw new Error(err);

  const cleanMobile = params.employeeMobile.trim() ? normalizeMobile(params.employeeMobile) : '';
  const ref = doc(collection(db, COL.queries));
  try {
    await setDoc(ref, {
      queryId: ref.id,
      employeeId: params.employeeId,
      employeeUid: user.uid,
      employeeName: params.employeeName.trim().slice(0, LIMITS.nameMax),
      employeeMobile: LIMITS.mobilePattern.test(cleanMobile) ? cleanMobile : '',
      category: params.category,
      subject: params.subject.trim().slice(0, LIMITS.querySubjectMax),
      message: params.message.trim().slice(0, LIMITS.queryMessageMax),
      status: 'Open',
      adminReply: '',
      repliedBy: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${COL.queries}/${ref.id}`);
  }
}

export async function replyToEmployeeQuery(params: {
  queryId: string;
  employeeId: string;
  status: QueryStatus;
  adminReply: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin login required.');
  const path = `${COL.queries}/${params.queryId}`;
  try {
    await updateDoc(doc(db, COL.queries, params.queryId), {
      status: params.status,
      adminReply: params.adminReply.trim().slice(0, LIMITS.queryReplyMax),
      repliedBy: user.uid,
      repliedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      action: 'REPLY_EMPLOYEE_QUERY',
      targetType: 'employee_query',
      targetId: params.queryId,
      summary: `Marked query from ${params.employeeId} as ${params.status}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteEmployeeQuery(queryId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, COL.queries, queryId));
    await logAuditEvent({
      action: 'DELETE_EMPLOYEE_QUERY',
      targetType: 'employee_query',
      targetId: queryId,
      summary: `Deleted employee query ${queryId}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COL.queries}/${queryId}`);
  }
}

// ---------------------------------------------------------------------------
// User Accounts & Admin Settings
// ---------------------------------------------------------------------------

export async function fetchAllUserAccounts(): Promise<UserAccount[]> {
  try {
    const q = query(collection(db, COL.users), limit(500));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapUserDoc(d.id, d.data()))
      .sort((a, b) => a.email.localeCompare(b.email));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COL.users);
  }
}

export async function upsertUserAccountDoc(params: {
  uid: string;
  email: string;
  displayName: string;
  mobile: string;
  role: UserRole;
  adminId?: string;
  employeeId: string;
  active: boolean;
  isNew: boolean;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin login required.');

  const uid = params.uid.trim();
  const validationError = validateUserAccountInput({ ...params, uid });
  if (validationError) {
    throw new Error(validationError);
  }

  const email = params.email.trim().toLowerCase();
  const displayName = params.displayName.trim();
  const mobile = params.mobile.trim() ? normalizeMobile(params.mobile) : '';
  const adminId = (params.adminId ?? '').trim().toUpperCase();
  const employeeId = params.employeeId.trim().toUpperCase();
  const ref = doc(db, COL.users, uid);
  const path = `${COL.users}/${uid}`;

  try {
    if (params.isNew) {
      await runTransaction(db, async (tx) => {
        const existing = await tx.get(ref);
        if (existing.exists()) {
          throw new Error(`Account UID "${uid}" is already linked. Edit the existing row instead.`);
        }
        tx.set(ref, {
          uid,
          email,
          displayName,
          mobile,
          role: params.role,
          adminId,
          employeeId,
          active: params.active,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    } else {
      await updateDoc(ref, {
        email,
        displayName,
        mobile,
        role: params.role,
        adminId,
        employeeId,
        active: params.active,
        updatedAt: serverTimestamp(),
      });
    }
    // Keep /employees/{employeeId}.authUid, attendance, and shift schedules synced for employee access
    if (params.role === 'employee' && employeeId) {
      const empRef = doc(db, COL.employees, employeeId);
      const empSnap = await getDoc(empRef);
      if (empSnap.exists()) {
        await updateDoc(empRef, {
          authUid: uid,
          updatedBy: user.uid,
          updatedAt: serverTimestamp(),
        });
      }

      const [attSnap, schedSnap] = await Promise.all([
        getDocs(query(collection(db, COL.attendance), where('employeeId', '==', employeeId), limit(450))),
        getDocs(query(collection(db, COL.schedules), where('employeeId', '==', employeeId), limit(450))),
      ]);
      if (!attSnap.empty) {
        const attBatch = writeBatch(db);
        attSnap.docs.forEach((docSnap) => {
          if (docSnap.data().employeeUid !== uid) {
            attBatch.update(docSnap.ref, {
              employeeUid: uid,
              markedBy: user.uid,
              markedByEmail: user.email || '',
              updatedAt: serverTimestamp(),
            });
          }
        });
        await attBatch.commit();
      }
      if (!schedSnap.empty) {
        const schedBatch = writeBatch(db);
        schedSnap.docs.forEach((docSnap) => {
          if (docSnap.data().employeeUid !== uid) {
            schedBatch.update(docSnap.ref, {
              employeeUid: uid,
              assignedBy: user.uid,
              updatedAt: serverTimestamp(),
            });
          }
        });
        await schedBatch.commit();
      }
    }

    await logAuditEvent({
      action: params.isNew ? 'LINK_USER_ACCOUNT' : 'UPDATE_USER_ACCOUNT',
      targetType: 'user',
      targetId: uid,
      summary: `${params.isNew ? 'Linked' : 'Updated'} ${params.role} account ${email}`,
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('is already linked')) throw error;
    handleFirestoreError(error, params.isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function fetchAdminSettings(): Promise<AdminSettingsDoc> {
  try {
    const snap = await getDoc(doc(db, COL.settings, 'general'));
    if (!snap.exists()) {
      return {
        portalName: PORTAL_NAME,
        facilityCode: 'TMK6',
        defaultShiftId: 'SHIFT_DAY',
        companyAddress: 'Amazon Now Fulfillment Hub – TMK6',
        weekoffPolicy: '1 rotational weekoff per 7 days',
        updatedBy: '',
        updatedAt: null,
      };
    }
    return mapSettingsDoc(snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${COL.settings}/general`);
  }
}

export async function saveAdminSettings(settings: Omit<AdminSettingsDoc, 'updatedBy' | 'updatedAt'>): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin login required.');
  const path = `${COL.settings}/general`;
  try {
    await setDoc(doc(db, COL.settings, 'general'), {
      portalName: settings.portalName.trim(),
      facilityCode: settings.facilityCode.trim().toUpperCase(),
      defaultShiftId: settings.defaultShiftId.trim(),
      companyAddress: settings.companyAddress.trim(),
      weekoffPolicy: settings.weekoffPolicy.trim(),
      updatedBy: user.uid,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      action: 'UPDATE_SETTINGS',
      targetType: 'settings',
      targetId: 'general',
      summary: `Updated portal settings (${settings.facilityCode})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ---------------------------------------------------------------------------
// Rotating 10-Second QR Attendance Config (/qr_attendance/live)
// ---------------------------------------------------------------------------

function mapQrConfigDoc(id: string, data: Record<string, unknown>): QrAttendanceConfigDoc {
  return {
    configId: String(data.configId ?? id),
    facilityCode: String(data.facilityCode ?? 'TMK6'),
    secret: String(data.secret ?? ''),
    slotSeconds: typeof data.slotSeconds === 'number' ? data.slotSeconds : QR_SLOT_SECONDS,
    active: data.active === true,
    updatedBy: String(data.updatedBy ?? ''),
    updatedAt: (data.updatedAt as Timestamp) ?? null,
  };
}

export function subscribeQrAttendanceConfig(
  onData: (config: QrAttendanceConfigDoc | null) => void,
  onError: (err: Error) => void,
): () => void {
  const ref = doc(db, COL.qrAttendance, QR_CONFIG_DOC_ID);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(mapQrConfigDoc(snap.id, snap.data()));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, `${COL.qrAttendance}/${QR_CONFIG_DOC_ID}`);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    },
  );
}

export async function fetchQrAttendanceConfig(): Promise<QrAttendanceConfigDoc | null> {
  const path = `${COL.qrAttendance}/${QR_CONFIG_DOC_ID}`;
  try {
    const snap = await getDoc(doc(db, COL.qrAttendance, QR_CONFIG_DOC_ID));
    if (!snap.exists()) return null;
    return mapQrConfigDoc(snap.id, snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveQrAttendanceConfig(params: {
  secret?: string;
  active?: boolean;
  facilityCode?: string;
}): Promise<QrAttendanceConfigDoc> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin login required.');
  const path = `${COL.qrAttendance}/${QR_CONFIG_DOC_ID}`;
  const ref = doc(db, COL.qrAttendance, QR_CONFIG_DOC_ID);
  const nextFacility = (params.facilityCode || 'TMK6').trim().toUpperCase().slice(0, 20);

  let savedSecret = params.secret || '';
  let savedActive = params.active !== false;

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists()) {
        const prev = snap.data();
        savedSecret = params.secret ?? (String(prev.secret || '') || generateQrSecret());
        savedActive = params.active ?? prev.active === true;
        tx.update(ref, {
          facilityCode: nextFacility,
          secret: savedSecret,
          slotSeconds: QR_SLOT_SECONDS,
          active: savedActive,
          updatedBy: user.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        savedSecret = params.secret ?? generateQrSecret();
        savedActive = params.active ?? true;
        tx.set(ref, {
          configId: QR_CONFIG_DOC_ID,
          facilityCode: nextFacility,
          secret: savedSecret,
          slotSeconds: QR_SLOT_SECONDS,
          active: savedActive,
          updatedBy: user.uid,
          updatedAt: serverTimestamp(),
        });
      }
    });

    await logAuditEvent({
      action: params.secret ? 'ROTATE_QR_SECRET' : savedActive ? 'ENABLE_QR_DESK' : 'PAUSE_QR_DESK',
      targetType: 'qr_attendance',
      targetId: QR_CONFIG_DOC_ID,
      summary: params.secret
        ? `Rotated 10-second QR attendance secret (${savedActive ? 'Active' : 'Paused'})`
        : `${savedActive ? 'Enabled' : 'Paused'} live QR attendance desk`,
    });

    return {
      configId: QR_CONFIG_DOC_ID,
      facilityCode: nextFacility,
      secret: savedSecret,
      slotSeconds: QR_SLOT_SECONDS,
      active: savedActive,
      updatedBy: user.uid,
      updatedAt: null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
