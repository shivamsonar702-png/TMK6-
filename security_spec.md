# Amazon Now – TMK6 Employee Management Portal Security Specification

## 1. Data Invariants
1. **Default Deny**: All unmatched Firestore paths deny read and write access.
2. **Verified Admin Gate**: Only verified users (`email_verified == true`) matching the primary admin email (`shivamsonar.702@gmail.com`), listed in `/admins/{uid}`, or having `/users/{uid}` with `role == 'admin'` and `active == true` can perform admin operations.
3. **No Self-Assigned Roles**: Users cannot create or edit `/users/{uid}` to grant themselves `admin`, change `employeeId`, or reactivate a disabled account. Only admins (or trusted Cloud Functions using Admin SDK) can write `/users`.
4. **Strict Employee Self-Read**: Active employees can `get` only their own `/users/{uid}` and their own `/employees/{employeeId}` (where `authUid == request.auth.uid`), and `list` only `/attendance` and `/leave_requests` where `resource.data.employeeUid == request.auth.uid`.
5. **No Employee Attendance Writes**: Employees can never create, update, or delete `/attendance` documents.
6. **Attendance Duplicate Prevention**: Attendance document IDs MUST equal `<employeeId>_<YYYY-MM-DD>` and `month` MUST equal `date[0:7]`. Referenced employee doc must exist.
7. **Leave Request Integrity**: Employees can only create leave requests for themselves (`employeeUid == request.auth.uid` and `employeeId == user.employeeId`) starting in `status == 'Pending'` with empty `adminNote`/`reviewedBy`. Employees cannot edit or approve requests once submitted; only admins can transition status to `Approved` or `Rejected` with `reviewedBy == request.auth.uid` and `reviewedAt == request.time`.
8. **Immutable Audit Trail**: `/audit_logs` is append-only (`create` by admins with `actorUid == request.auth.uid`, `createdAt == request.time`). Updates and deletes are denied for everyone.
9. **Admin-Only Configuration**: `/admin_settings` and `/audit_logs` are completely inaccessible to employees and unauthenticated users.
10. **PII Isolation**: `/employees`, `/users`, and `/staffProfiles` never permit blanket `isSignedIn()` reads or unauthenticated lookups. Non-email logins (Employee ID / mobile) resolve through the trusted `resolveLoginIdentifier` Cloud Function.
11. **Temporal Integrity & Path Hardening**: Every single-doc path parameter passes `isValidId()`/`isValidEmployeeId()`. Every `createdAt` equals `request.time` on create and stays immutable on update; every `updatedAt` equals `request.time` on update.
12. **Strict Schema Enforcement**: Every `create` uses `hasAll()` + `hasOnly()`; every `update` calls `isValid[Entity]()` and restricts mutations via `incoming().diff(existing()).affectedKeys().hasOnly(...)`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Employee Scraping**: `GET /employees` with `auth == null`.
2. **Self-Role Escalation**: Employee updates `/users/{ownUid}` with `{ "role": "admin" }`.
3. **Spoofed Unverified Primary Admin**: Token with `email: "shivamsonar.702@gmail.com"`, `email_verified: false` reads `/employees`.
4. **Cross-Employee Attendance Read**: Employee A queries `/attendance` with `where('employeeUid', '==', employeeB.uid)`.
5. **Employee Attendance Self-Mark**: Employee writes `/attendance/EMP001_2026-12-29` with `{ "status": "Present" }`.
6. **Employee Leave Self-Approval**: Employee updates own leave request with `{ "status": "Approved", "adminNote": "ok" }`.
7. **Duplicate / Mismatched Attendance ID**: Admin writes `/attendance/FAKE_DOC_ID` where `employeeId: "EMP001"`, `date: "2026-12-29"`.
8. **Shadow Field Injection**: Admin writes `/employees/EMP001` with extra ghost field `{ "isSuperAdmin": true }`.
9. **Tampering with Audit Logs**: Admin or employee calls `UPDATE` or `DELETE` on `/audit_logs/LOG001`.
10. **Employee Reading Admin Settings**: Active employee calls `GET /admin_settings/general`.
11. **Forged Leave Identity**: Employee A creates leave request with `employeeUid: employeeB.uid`.
12. **Poisoned Timestamp / Oversized ID**: Admin writes `/employees/<200-char-junk>` or sets `createdAt` to a client-forged past timestamp.

## 3. Red Team Audit Checklist
- Identity spoofing blocked (`markedBy`, `actorUid`, `employeeUid`, `createdBy` strictly match `request.auth.uid`).
- Email spoofing blocked (`email_verified == true` enforced).
- Blanket `list` queries eliminated (`list` evaluates `isAdmin()` or `resource.data.employeeUid == request.auth.uid`).
- Legacy collections (`/admins`, `/staffProfiles`) preserved and locked down.
- ESLint `@firebase/eslint-plugin-security-rules` clean with zero errors.
