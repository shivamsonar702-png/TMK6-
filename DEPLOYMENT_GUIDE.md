# Amazon Now – TMK6 Employee Management Portal
## Firebase Setup, Security Rules, Cloud Functions & Deployment Guide

> **Important Status Note**: Your Firestore database (`ai-studio-amazontmk6-94f1c217-c32f-40cd-ba63-33652ca98595`) and hardened `firestore.rules` are configured and deployed on project `rising-passkey-j3zd3`. However, **Email/Password Authentication** and **Firebase Cloud Functions** (`functions/src/index.ts`) require manual enablement/deployment from your Firebase Console & CLI before the portal can be considered production-ready.

---

### 1. Firebase Configuration
Your client app reads configuration from `firebase-applet-config.json` and connects to the explicit named Firestore database:
```ts
const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
```
Never place Firebase service account keys or private admin credentials in frontend code.

---

### 2. Firestore Database Structure
| Collection | Document ID | Purpose |
| :--- | :--- | :--- |
| `users` | `{uid}` | Authoritative role directory (`admin` \| `employee`), linked `employeeId`, `adminId`, `active` status. |
| `employees` | `EMP001`, `EMP002`, ... | Master employee roster with `authUid`, `mobile`, `email`, `designation`, `shiftId`, `joiningDate`, `status`. |
| `attendance` | `<employeeId>_<YYYY-MM-DD>` | Single attendance entry per employee per date (duplicate-proof). Includes `employeeUid` for strict self-read rules. |
| `leave_requests` | `{requestId}` | Employee leave requests (`Pending` → `Approved` \| `Rejected` with admin note). |
| `shifts` | `{shiftId}` | Shift schedules (`Morning`, `Day`, `Afternoon`, `Night`, etc.). |
| `audit_logs` | `{logId}` | Append-only immutable trail of admin actions (no update/delete allowed). |
| `admin_settings` | `general` | Facility settings (admin-only read/write). |
| `admins` | `{uid}` | Bootstrap admin UID whitelist. |
| `staffProfiles` | `{uid}` | Legacy private staff profile records (retained and locked down). |

---

### 3. Firebase Authentication Setup
1. Open the [Firebase Console](https://console.firebase.google.com/project/rising-passkey-j3zd3/authentication/providers).
2. Enable **Email/Password** sign-in provider (in addition to **Google**).
3. Under **Authentication → Settings → Authorized domains**, confirm your preview and hosting domains are listed.

---

### 4. Initial Admin Creation Instructions
1. Sign in once using **Continue with Google (Primary Admin)** with `shivamsonar.702@gmail.com` (already authorized as primary verified admin in `firestore.rules`).
2. To enable **Admin ID / Email + Password** login for the primary admin:
   - In **Firebase Console → Authentication → Users**, create or link a password for `shivamsonar.702@gmail.com` (mark email verified).
   - Copy the user's `UID`.
   - In **Firestore → `users/{UID}`**, create a document with:
     - `uid`: `<UID>`
     - `email`: `"shivamsonar.702@gmail.com"`
     - `displayName`: `"Shivam Sonar"`
     - `mobile`: `""`
     - `role`: `"admin"`
     - `adminId`: `"ADMIN001"`
     - `employeeId`: `"EMP001"`
     - `active`: `true`
     - `createdBy`: `<UID>`
     - `createdAt` / `updatedAt`: server timestamp
3. Inside the Admin Portal, click **Seed Initial TMK6 Records** on the Dashboard or Employees page to populate `EMP001` (Shivam Sonar – Sr. Shift Incharge), `EMP002` (Suhel F. – Shift Incharge), `EMP003` (Aditya Sharma – Shift Incharge), and the 4 default shifts.

---

### 5. Firestore Security Rules
Rules live in `/firestore.rules` and are validated with `@firebase/eslint-plugin-security-rules`:
```bash
npx eslint firestore.rules
firebase deploy --only firestore:rules,firestore:indexes
```

---

### 6. Required Cloud Functions (`/functions`)
Deploying the Cloud Functions enables:
- **`resolveLoginIdentifier`**: Securely maps Admin ID / Employee ID (`EMP001`) / 10-digit mobile number to a Firebase Auth email without exposing `/users` or `/employees` publicly.
- **`createEmployeeAccount`**: Creates Firebase Auth accounts with verified emails, assigns custom claims and `/users/{uid}` role docs, links `authUid` on `/employees/{employeeId}`, and backfills `employeeUid` on existing attendance logs.
- **`setUserRole`**: Changes user roles securely as a verified admin.
- **`setEmployeeActiveStatus`**: Enables/disables accounts in both Firebase Auth and Firestore.

Deploy commands (requires Blaze plan on a user-owned Firebase project):
```bash
cd functions
npm install
npm run build
cd ..
firebase deploy --only functions
```

---

### 7. Employee Account Creation Workflow
1. Admin adds the employee in **Employee Management** (ID auto-generates as `EMP001`, `EMP002`, `EMP003`, ...).
2. Admin clicks **Create Login** on the employee's row and sets their login email and temporary password (min 8 chars).
3. The `createEmployeeAccount` Cloud Function provisions the Firebase Auth account, stores the role in `/users/{uid}`, and writes an audit log entry.
4. Share the Employee ID + temporary password securely with the employee. They should change their password from **My Profile & Security** (or use **Forgot Password** on the login page).

---

### 8. Firebase Hosting Deployment Instructions
```bash
npm install
npm run build
firebase deploy --only hosting
```

---

### 9. Testing Checklist (Both Login Roles)
- [ ] **Admin Login**: Verify verified admin logs into Admin Dashboard via Google or Email/Password; unverified or wrong credentials are rejected.
- [ ] **Employee Login**: Verify employee logs in using Employee ID (`EMP001`), mobile number, or email + password; deactivated employees are blocked immediately.
- [ ] **Duplicate Prevention**: Attempting to save attendance twice for `EMP001` on the same date updates the single doc `EMP001_YYYY-MM-DD` rather than creating duplicates.
- [ ] **Bulk Attendance**: Confirmation modal appears before bulk updates; audit log entry is recorded.
- [ ] **Employee Isolation**: Confirm an employee account receives `PERMISSION_DENIED` if querying another employee's attendance, `/employees`, `/audit_logs`, `/admin_settings`, or attempting to write `/attendance` or approve their own `/leave_requests`.
- [ ] **Leave Workflow**: Employee submits `Pending` leave → Admin approves/rejects with note → Employee sees updated status and note immediately.
- [ ] **Reports**: Test Daily/Weekly/Date Range/Monthly filters, Excel `.xlsx` download, PDF `.pdf` download, Print, and Copy to clipboard.
