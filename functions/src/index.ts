import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

/**
 * Amazon Now – TMK6 Employee Management Portal
 * Trusted Firebase Cloud Functions (2nd Gen)
 *
 * NOTE: Deploy this folder separately via `firebase deploy --only functions`
 * on a Blaze-enabled Firebase project. Never place service account keys in frontend code.
 */

const FIRESTORE_DATABASE_ID = 'ai-studio-amazontmk6-94f1c217-c32f-40cd-ba63-33652ca98595';
const PRIMARY_ADMIN_EMAIL = 'shivamsonar.702@gmail.com';
const MOBILE_AUTH_DOMAIN = 'mobile.amazontmk6.in';

const app = getApps().length ? getApps()[0] : initializeApp();
const db = getFirestore(app, FIRESTORE_DATABASE_ID);
const adminAuth = getAuth(app);

async function requireVerifiedAdmin(auth: { uid: string; token: Record<string, unknown> } | undefined) {
  if (!auth?.uid) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }
  const email = typeof auth.token.email === 'string' ? auth.token.email.toLowerCase() : '';
  const emailVerified = auth.token.email_verified === true;
  if (emailVerified && email === PRIMARY_ADMIN_EMAIL.toLowerCase()) {
    return { uid: auth.uid, email };
  }

  const adminDoc = await db.collection('admins').doc(auth.uid).get();
  if (emailVerified && adminDoc.exists) {
    return { uid: auth.uid, email };
  }

  const userDoc = await db.collection('users').doc(auth.uid).get();
  const data = userDoc.data();
  if (userDoc.exists && data?.role === 'admin' && data?.active === true) {
    return { uid: auth.uid, email };
  }

  throw new HttpsError('permission-denied', 'Verified admin privileges are required.');
}

async function writeAuditLog(params: {
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  actorUid: string;
  actorEmail: string;
}) {
  const ref = db.collection('audit_logs').doc();
  await ref.set({
    logId: ref.id,
    action: params.action.slice(0, 60),
    targetType: params.targetType.slice(0, 40),
    targetId: params.targetId.slice(0, 128),
    summary: params.summary.slice(0, 300),
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    createdAt: FieldValue.serverTimestamp(),
  });
}

function normalizeMobile(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits.slice(0, 10);
}

function mobileToAuthEmail(mobile: string): string {
  const clean = normalizeMobile(mobile);
  return /^[0-9]{10}$/.test(clean) ? `${clean}@${MOBILE_AUTH_DOMAIN}` : '';
}

/**
 * Resolves an Admin ID, Employee ID (EMP001), or 10-digit mobile number to its
 * Firebase Auth login email without exposing /users or /employees to unauthenticated clients.
 */
export const resolveLoginIdentifier = onCall(async (request) => {
  const identifier = typeof request.data?.identifier === 'string' ? request.data.identifier.trim() : '';
  const portal = request.data?.portal === 'admin' ? 'admin' : 'employee';

  if (!identifier || identifier.length > 160) {
    throw new HttpsError('invalid-argument', 'Enter a valid ID, mobile number, or email.');
  }

  if (identifier.includes('@')) {
    return { email: identifier.toLowerCase() };
  }

  if (portal === 'admin') {
    const snap = await db
      .collection('users')
      .where('adminId', '==', identifier.toUpperCase())
      .where('role', '==', 'admin')
      .where('active', '==', true)
      .limit(1)
      .get();
    if (snap.empty) {
      throw new HttpsError('not-found', 'No active admin account found for that Admin ID.');
    }
    return { email: String(snap.docs[0].data().email) };
  }

  const cleanMobile = normalizeMobile(identifier);
  if (/^[0-9]{10}$/.test(cleanMobile)) {
    const empSnap = await db
      .collection('employees')
      .where('mobile', '==', cleanMobile)
      .where('status', '==', 'active')
      .limit(1)
      .get();
    if (empSnap.empty) {
      throw new HttpsError('not-found', 'No active employee account found for that mobile number.');
    }
    const empData = empSnap.docs[0].data();
    let email = String(empData.email || '').trim().toLowerCase();
    if (!email && empData.authUid) {
      try {
        const authUser = await adminAuth.getUser(String(empData.authUid));
        email = (authUser.email || '').toLowerCase();
      } catch {
        // Fall back to deterministic mobile auth email below
      }
    }
    return { email: email || mobileToAuthEmail(cleanMobile) };
  }

  const empDoc = await db.collection('employees').doc(identifier.toUpperCase()).get();
  if (!empDoc.exists || empDoc.data()?.status !== 'active') {
    throw new HttpsError('not-found', 'No active employee account found for that Employee Code.');
  }
  const empData = empDoc.data()!;
  let email = String(empData.email || '').trim().toLowerCase();
  if (!email && empData.authUid) {
    try {
      const authUser = await adminAuth.getUser(String(empData.authUid));
      email = (authUser.email || '').toLowerCase();
    } catch {
      // Fall back to deterministic mobile auth email below
    }
  }
  if (!email && empData.mobile) {
    email = mobileToAuthEmail(String(empData.mobile));
  }
  if (!email) {
    throw new HttpsError('failed-precondition', 'This employee does not have a registered mobile number or email yet.');
  }
  return { email };
});

/**
 * Privileged account provisioning: creates a Firebase Auth user with a verified email,
 * links the UID to /employees/{employeeId}, creates /users/{uid} with role = 'employee' or 'admin',
 * and backfills employeeUid on existing attendance documents for that employee.
 */
export const createEmployeeAccount = onCall(async (request) => {
  const actor = await requireVerifiedAdmin(request.auth);

  const employeeId = typeof request.data?.employeeId === 'string' ? request.data.employeeId.trim().toUpperCase() : '';
  const rawEmail = typeof request.data?.email === 'string' ? request.data.email.trim().toLowerCase() : '';
  const password = typeof request.data?.password === 'string' ? request.data.password : '';
  const role = request.data?.role === 'admin' ? 'admin' : 'employee';

  if (!/^[A-Za-z0-9_-]{1,32}$/.test(employeeId)) {
    throw new HttpsError('invalid-argument', 'Valid Employee Code is required.');
  }
  if (rawEmail && (!rawEmail.includes('@') || rawEmail.length > 160)) {
    throw new HttpsError('invalid-argument', 'Enter a valid optional email address.');
  }
  if (password.length < 6) {
    throw new HttpsError('invalid-argument', 'Password must be at least 6 characters.');
  }

  const empRef = db.collection('employees').doc(employeeId);
  const empSnap = await empRef.get();
  if (!empSnap.exists) {
    throw new HttpsError('not-found', `Employee ${employeeId} does not exist.`);
  }
  const empData = empSnap.data()!;
  const empMobile = normalizeMobile(empData.mobile);
  const email = rawEmail || mobileToAuthEmail(empMobile);
  if (!email) {
    throw new HttpsError('invalid-argument', 'Add a 10-digit mobile number or an optional email address first.');
  }

  const userRecord = await adminAuth.createUser({
    email,
    password,
    displayName: String(empData.name || employeeId),
    emailVerified: true,
    disabled: empData.status !== 'active',
  });

  await adminAuth.setCustomUserClaims(userRecord.uid, { role, employeeId });

  const now = FieldValue.serverTimestamp();
  const batch = db.batch();

  batch.set(db.collection('users').doc(userRecord.uid), {
    uid: userRecord.uid,
    email,
    displayName: String(empData.name || employeeId),
    mobile: empMobile,
    role,
    adminId: role === 'admin' ? employeeId : '',
    employeeId,
    active: empData.status === 'active',
    createdBy: actor.uid,
    createdAt: now,
    updatedAt: now,
  });

  batch.update(empRef, {
    authUid: userRecord.uid,
    email: rawEmail || String(empData.email || ''),
    updatedBy: actor.uid,
    updatedAt: now,
  });

  if (role === 'admin') {
    batch.set(db.collection('admins').doc(userRecord.uid), {
      uid: userRecord.uid,
      label: String(empData.name || employeeId),
      createdBy: actor.uid,
      createdAt: now,
    });
  }

  await batch.commit();

  // Backfill employeeUid on existing attendance records so the employee can view their history
  const attSnap = await db.collection('attendance').where('employeeId', '==', employeeId).limit(500).get();
  if (!attSnap.empty) {
    const attBatch = db.batch();
    attSnap.docs.forEach((docSnap) => {
      attBatch.update(docSnap.ref, { employeeUid: userRecord.uid });
    });
    await attBatch.commit();
  }

  await writeAuditLog({
    action: 'PROVISION_ACCOUNT',
    targetType: 'user',
    targetId: userRecord.uid,
    summary: `Created ${role} login for ${employeeId} (${email})`,
    actorUid: actor.uid,
    actorEmail: actor.email,
  });

  return { uid: userRecord.uid, email, employeeId, role };
});

/**
 * Updates a user's role strictly via trusted admin authority.
 */
export const setUserRole = onCall(async (request) => {
  const actor = await requireVerifiedAdmin(request.auth);
  const targetUid = typeof request.data?.targetUid === 'string' ? request.data.targetUid.trim() : '';
  const role = request.data?.role === 'admin' ? 'admin' : 'employee';

  if (!targetUid || !/^[a-zA-Z0-9_-]{1,128}$/.test(targetUid)) {
    throw new HttpsError('invalid-argument', 'Valid targetUid is required.');
  }

  const userRef = db.collection('users').doc(targetUid);
  const userSnap = await userRef.get();
  if (!userSnap.exists) {
    throw new HttpsError('not-found', 'User account document not found.');
  }
  const userData = userSnap.data()!;

  await adminAuth.setCustomUserClaims(targetUid, {
    role,
    employeeId: String(userData.employeeId || ''),
  });

  const batch = db.batch();
  batch.update(userRef, {
    role,
    updatedAt: FieldValue.serverTimestamp(),
  });
  if (role === 'admin') {
    batch.set(db.collection('admins').doc(targetUid), {
      uid: targetUid,
      label: String(userData.displayName || userData.email || targetUid),
      createdBy: actor.uid,
      createdAt: FieldValue.serverTimestamp(),
    });
  } else {
    batch.delete(db.collection('admins').doc(targetUid));
  }
  await batch.commit();

  await writeAuditLog({
    action: 'UPDATE_USER_ROLE',
    targetType: 'user',
    targetId: targetUid,
    summary: `Changed role for ${userData.email || targetUid} to ${role}`,
    actorUid: actor.uid,
    actorEmail: actor.email,
  });

  return { targetUid, role };
});

/**
 * Activates or deactivates an employee account in both Firebase Auth and Firestore.
 */
export const setEmployeeActiveStatus = onCall(async (request) => {
  const actor = await requireVerifiedAdmin(request.auth);
  const employeeId = typeof request.data?.employeeId === 'string' ? request.data.employeeId.trim().toUpperCase() : '';
  const active = request.data?.active === true;

  const empRef = db.collection('employees').doc(employeeId);
  const empSnap = await empRef.get();
  if (!empSnap.exists) {
    throw new HttpsError('not-found', 'Employee not found.');
  }
  const authUid = String(empSnap.data()?.authUid || '');

  const batch = db.batch();
  batch.update(empRef, {
    status: active ? 'active' : 'inactive',
    updatedBy: actor.uid,
    updatedAt: FieldValue.serverTimestamp(),
  });

  if (authUid) {
    await adminAuth.updateUser(authUid, { disabled: !active });
    batch.update(db.collection('users').doc(authUid), {
      active,
      updatedAt: FieldValue.serverTimestamp(),
    });
  }

  await batch.commit();

  await writeAuditLog({
    action: active ? 'ACTIVATE_EMPLOYEE' : 'DEACTIVATE_EMPLOYEE',
    targetType: 'employee',
    targetId: employeeId,
    summary: `${active ? 'Activated' : 'Deactivated'} employee ${employeeId}`,
    actorUid: actor.uid,
    actorEmail: actor.email,
  });

  return { employeeId, active };
});

/**
 * Allows a verified admin to set or reset an employee's Firebase Auth password
 * directly via Firebase Admin SDK without storing passwords in Firestore.
 */
export const adminSetEmployeePassword = onCall(async (request) => {
  const actor = await requireVerifiedAdmin(request.auth);
  const rawUid = typeof request.data?.uid === 'string' ? request.data.uid.trim() : '';
  const rawEmpId = typeof request.data?.employeeId === 'string' ? request.data.employeeId.trim().toUpperCase() : '';
  const rawMobile = typeof request.data?.mobile === 'string' ? normalizeMobile(request.data.mobile) : '';
  const password = typeof request.data?.password === 'string' ? request.data.password : '';

  if (password.length < 6) {
    throw new HttpsError('invalid-argument', 'Password must be at least 6 characters.');
  }

  let targetUid = rawUid;
  if (!targetUid && rawEmpId) {
    const empSnap = await db.collection('employees').doc(rawEmpId).get();
    if (empSnap.exists) {
      targetUid = String(empSnap.data()?.authUid || '');
    }
  }
  if (!targetUid && rawMobile) {
    const userByMobile = await adminAuth.getUserByEmail(mobileToAuthEmail(rawMobile)).catch(() => null);
    if (userByMobile) {
      targetUid = userByMobile.uid;
    }
  }
  if (!targetUid) {
    throw new HttpsError('not-found', 'No linked Firebase Auth user found for this employee.');
  }

  await adminAuth.updateUser(targetUid, { password });

  await writeAuditLog({
    action: 'RESET_USER_PASSWORD',
    targetType: 'user',
    targetId: targetUid,
    summary: `Admin updated login password for ${rawEmpId || rawMobile || targetUid}`,
    actorUid: actor.uid,
    actorEmail: actor.email,
  });

  return { uid: targetUid };
});
