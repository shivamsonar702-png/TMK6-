import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  Auth,
  browserLocalPersistence,
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  inMemoryPersistence,
  setPersistence,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import { getFunctions } from 'firebase/functions';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const functions = getFunctions(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export async function configureAuthPersistence(remember: boolean): Promise<void> {
  await setPersistence(auth, remember ? browserLocalPersistence : browserSessionPersistence);
}

const SECONDARY_APP_NAME = 'tmk6-provisioning';

/**
 * Returns an isolated Firebase Auth instance backed by in-memory persistence
 * so an admin can create real employee Auth accounts without signing out
 * their own session.
 */
export async function getSecondaryAuth(): Promise<Auth> {
  const secondaryApp = getApps().some((a) => a.name === SECONDARY_APP_NAME)
    ? getApp(SECONDARY_APP_NAME)
    : initializeApp(firebaseConfig, SECONDARY_APP_NAME);
  const secondaryAuth = getAuth(secondaryApp);
  await setPersistence(secondaryAuth, inMemoryPersistence);
  return secondaryAuth;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function formatUserFriendlyError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (parsed.error) {
      if (parsed.error.includes('Quota exceeded')) {
        return 'Daily database quota exceeded. Quota resets at midnight Pacific time.';
      }
      if (parsed.error.includes('Missing or insufficient permissions')) {
        const path = parsed.path || '';
        let area = '';
        if (path.startsWith('attendance')) area = 'attendance (punch in/out)';
        else if (path.startsWith('shift_schedules')) area = 'weekly shift schedule';
        else if (path.startsWith('employee_queries')) area = 'help queries';
        else if (path.startsWith('leave_requests')) area = 'leave requests';
        else if (path.startsWith('shifts')) area = 'shifts';
        else if (path.startsWith('employees')) area = 'employee profile';
        else if (path.startsWith('qr_attendance')) area = 'QR attendance desk';
        if (area) {
          return `Access denied while accessing ${area}. Verify your account role or contact your TMK6 admin.`;
        }
        return 'Access denied by Firebase security rules. Verify your account role.';
      }
      return parsed.error;
    }
  } catch {
    // Plain message
  }
  if (raw.includes('Quota exceeded')) {
    return 'Daily database quota exceeded. Quota resets at midnight Pacific time.';
  }
  if (raw.includes('auth/invalid-credential') || raw.includes('auth/wrong-password')) {
    return 'Invalid ID/email or password. Please check your credentials and try again.';
  }
  if (raw.includes('auth/user-not-found')) {
    return 'No Firebase account found for that email address.';
  }
  if (raw.includes('auth/user-disabled')) {
    return 'This account has been deactivated by an administrator.';
  }
  if (raw.includes('auth/operation-not-allowed')) {
    return 'Email/Password sign-in is not yet enabled in Firebase Console. Enable it under Authentication → Sign-in method (or use Google Admin Sign-In).';
  }
  if (raw.includes('auth/email-already-in-use')) {
    return 'A login account already exists for this mobile number or email. Ask the employee to change their password inside Employee Portal → Profile, or update/delete it in Firebase Console → Authentication → Users.';
  }
  if (raw.includes('auth/weak-password')) {
    return 'Password is too weak. Use at least 6 characters.';
  }
  if (raw.includes('auth/too-many-requests')) {
    return 'Too many failed attempts. Please wait a moment or reset your password.';
  }
  if (raw.includes('auth/requires-recent-login')) {
    return 'Please verify your current password before updating it.';
  }
  if (raw.includes('functions/not-found') || raw.includes('functions/internal') || raw.includes('CORS')) {
    return 'Cloud Functions are not deployed yet. Sign in with your registered email address, or deploy /functions using the Deployment Guide.';
  }
  if (raw.includes('popup-closed-by-user')) {
    return 'Sign-in window was closed before completing login.';
  }
  return raw;
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
