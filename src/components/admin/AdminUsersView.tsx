import {
  AlertCircle,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  EmployeeDoc,
  LIMITS,
  PRIMARY_ADMIN_EMAIL,
  UserAccount,
  UserRole,
} from '../../types/workforce';
import { formatUserFriendlyError } from '../../lib/firebase';
import {
  formatMobile,
  formatUserVisibleEmail,
  MIN_PASSWORD_LENGTH,
  mobileToAuthEmail,
  normalizeMobile,
  validateMobilePasswordProvisionInput,
  validateUserAccountInput,
} from '../../lib/workforce';
import {
  fetchAllUserAccounts,
  provisionEmployeeLogin,
  setEmployeePasswordViaFunction,
  setUserRoleViaFunction,
  upsertUserAccountDoc,
} from '../../lib/workforceService';
import { EmployeeMascot } from '../EmployeeMascot';

interface AdminUsersViewProps {
  employees: EmployeeDoc[];
  onToast: (type: 'success' | 'error', message: string) => void;
}

export function AdminUsersView({ employees, onToast }: AdminUsersViewProps) {
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [loading, setLoading] = useState(false);

  // Link / Edit Existing UID modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [isNew, setIsNew] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uid, setUid] = useState('');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [mobile, setMobile] = useState('');
  const [role, setRole] = useState<UserRole>('employee');
  const [adminId, setAdminId] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [active, setActive] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  // Add User / Password modal state (mobile number + password -> real Firebase Auth)
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedEmpId, setSelectedEmpId] = useState('');
  const [createName, setCreateName] = useState('');
  const [createEmpId, setCreateEmpId] = useState('');
  const [createMobile, setCreateMobile] = useState('');
  const [createEmail, setCreateEmail] = useState('');
  const [createPassword, setCreatePassword] = useState('');
  const [createShowPw, setCreateShowPw] = useState(false);
  const [createRole, setCreateRole] = useState<UserRole>('employee');
  const [createActive, setCreateActive] = useState(true);
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // Admin password reset modal state (uses Cloud Function when deployed)
  const [resetTarget, setResetTarget] = useState<UserAccount | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetShowPw, setResetShowPw] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchAllUserAccounts();
      setUsers(list);
    } catch (err) {
      onToast('error', formatUserFriendlyError(err));
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const openCreateUserPassword = () => {
    setSelectedEmpId('');
    setCreateName('');
    setCreateEmpId('');
    setCreateMobile('');
    setCreateEmail('');
    setCreatePassword('');
    setCreateShowPw(false);
    setCreateRole('employee');
    setCreateActive(true);
    setCreateError(null);
    setCreateOpen(true);
  };

  const handleSelectEmployeePreset = (empId: string) => {
    setSelectedEmpId(empId);
    setCreateError(null);
    if (!empId) return;
    const emp = employees.find((e) => e.employeeId === empId);
    if (!emp) return;
    setCreateEmpId(emp.employeeId);
    setCreateName(emp.name);
    setCreateMobile(emp.mobile ? normalizeMobile(emp.mobile) : '');
    setCreateEmail(emp.email || '');
    setCreateActive(emp.status === 'active');
  };

  const handleCreateUserPassword = async (e: FormEvent) => {
    e.preventDefault();
    setCreateError(null);

    const validationError = validateMobilePasswordProvisionInput({
      displayName: createName,
      mobile: createMobile,
      email: createEmail,
      employeeId: createEmpId,
      password: createPassword,
    });
    if (validationError) {
      setCreateError(validationError);
      return;
    }

    setCreating(true);
    try {
      const cleanMobile = createMobile.trim() ? normalizeMobile(createMobile) : '';
      const res = await provisionEmployeeLogin({
        employeeId: createEmpId,
        displayName: createName,
        mobile: cleanMobile,
        email: createEmail,
        password: createPassword,
        role: createRole,
        active: createActive,
      });
      onToast(
        'success',
        `Login created for ${cleanMobile || formatUserVisibleEmail(res.email)}. They can now sign in with that mobile number and password.`,
      );
      setCreateOpen(false);
      await loadUsers();
    } catch (err) {
      const msg = formatUserFriendlyError(err);
      setCreateError(msg);
      onToast('error', msg);
    } finally {
      setCreating(false);
    }
  };

  const handleAdminResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetError(null);
    if (resetPassword.length < MIN_PASSWORD_LENGTH) {
      setResetError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    setResetting(true);
    try {
      await setEmployeePasswordViaFunction({
        uid: resetTarget.uid,
        employeeId: resetTarget.employeeId,
        mobile: resetTarget.mobile,
        password: resetPassword,
      });
      onToast(
        'success',
        `Updated password for ${resetTarget.mobile || resetTarget.displayName}.`,
      );
      setResetTarget(null);
      setResetPassword('');
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      const friendly =
        raw.includes('functions/not-found') ||
        raw.includes('functions/internal') ||
        raw.includes('CORS') ||
        raw.includes('Failed to fetch')
          ? 'Direct password override for existing accounts requires deploying /functions (adminSetEmployeePassword) on the Blaze plan. Meanwhile, employees can change their own password inside Employee Portal → Profile → Change Password.'
          : formatUserFriendlyError(err);
      setResetError(friendly);
    } finally {
      setResetting(false);
    }
  };

  const openAdd = () => {
    setIsNew(true);
    setUid('');
    setEmail('');
    setDisplayName('');
    setMobile('');
    setRole('employee');
    setAdminId('');
    setEmployeeId('');
    setActive(true);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (u: UserAccount) => {
    setIsNew(false);
    setUid(u.uid);
    setEmail(u.email);
    setDisplayName(u.displayName);
    setMobile(u.mobile);
    setRole(u.role);
    setAdminId(u.adminId ?? '');
    setEmployeeId(u.employeeId);
    setActive(u.active);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const effectiveEmail =
      email.trim() || (role === 'employee' ? mobileToAuthEmail(mobile) : '');

    const validationError = validateUserAccountInput({
      uid,
      email: effectiveEmail,
      displayName,
      mobile,
      role,
      adminId,
      employeeId,
    });
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setSaving(true);
    try {
      await upsertUserAccountDoc({
        uid: uid.trim(),
        email: effectiveEmail,
        displayName,
        mobile,
        role,
        adminId,
        employeeId,
        active,
        isNew,
      });
      if (!isNew) {
        try {
          await setUserRoleViaFunction(uid.trim(), role);
        } catch {
          // Custom claim sync is optional until Cloud Functions are deployed
        }
      }
      onToast(
        'success',
        `${isNew ? 'Linked' : 'Updated'} account ${formatUserVisibleEmail(effectiveEmail)}.`,
      );
      setModalOpen(false);
      await loadUsers();
    } catch (err) {
      const msg = formatUserFriendlyError(err);
      setFormError(msg);
      onToast('error', msg);
    } finally {
      setSaving(false);
    }
  };

  const copyUid = async (val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      onToast('success', 'UID copied.');
    } catch {
      onToast('error', 'Failed to copy UID.');
    }
  };

  return (
    <div className="space-y-5">
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">User / Password Management</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Create employee logins using a 10-digit mobile number and password (email optional).
            Passwords are stored securely in Firebase Authentication—never in Firestore.
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Primary verified admin: <span className="font-mono font-semibold text-slate-600">{PRIMARY_ADMIN_EMAIL}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadUsers()}
            disabled={loading}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Link Existing UID
          </button>
          <button
            type="button"
            onClick={openCreateUserPassword}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-4 rounded-xl bg-[#FF9900] hover:bg-[#e68a00] text-[#131921] text-xs sm:text-sm font-bold cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            Add User / Password
          </button>
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-600">
                <th className="py-3 px-4 font-bold">Name / Mobile / Email</th>
                <th className="py-3 px-4 font-bold">UID</th>
                <th className="py-3 px-4 font-bold">Role</th>
                <th className="py-3 px-4 font-bold">Code</th>
                <th className="py-3 px-4 font-bold">Status</th>
                <th className="py-3 px-4 font-bold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {users.map((u) => (
                <tr key={u.uid} className="hover:bg-slate-50">
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2.5">
                      <EmployeeMascot employeeId={u.employeeId || u.adminId || u.uid} size="sm" />
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900">{u.displayName || '—'}</p>
                        <p className="text-xs font-mono text-slate-700">
                          {u.mobile ? formatMobile(u.mobile) : 'No mobile set'}
                        </p>
                        <p className="text-[11px] text-slate-500">{formatUserVisibleEmail(u.email)}</p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <button
                      type="button"
                      onClick={() => void copyUid(u.uid)}
                      className="inline-flex items-center gap-1 font-mono text-xs text-slate-600 hover:text-[#131921] cursor-pointer"
                    >
                      <span>{u.uid.slice(0, 12)}…</span>
                      <Copy className="w-3 h-3" />
                    </button>
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-lg border capitalize ${
                        u.role === 'admin'
                          ? 'bg-[#232F3E] text-[#FF9900] border-[#232F3E]'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {u.role === 'admin' && <ShieldCheck className="w-3 h-3" />}
                      {u.role}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-700">
                    {u.role === 'admin' ? u.adminId || 'ADMIN' : u.employeeId || '—'}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`text-xs font-semibold px-2.5 py-0.5 rounded-lg border ${
                        u.active
                          ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                          : 'text-red-700 bg-red-50 border-red-200'
                      }`}
                    >
                      {u.active ? 'Active' : 'Disabled'}
                    </span>
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setResetTarget(u);
                          setResetPassword('');
                          setResetShowPw(false);
                          setResetError(null);
                        }}
                        title="Set / reset password"
                        aria-label={`Set password for ${u.displayName || u.mobile || u.uid}`}
                        className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-[#9a5700] hover:bg-amber-100 cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(u)}
                        title="Edit user account"
                        aria-label={`Edit ${u.displayName || u.mobile || u.uid}`}
                        className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!loading && users.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                    No user logins created yet. Click <strong>Add User / Password</strong> to feed an employee mobile number and password.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* ADD USER / PASSWORD MODAL (Creates real Firebase Auth user) */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl w-full max-w-md max-h-[92vh] overflow-y-auto shadow-2xl border border-slate-200">
            <div className="px-6 py-4 bg-[#131921] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#FF9900]" />
                <h3 className="text-base font-bold">Add User / Password</h3>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateUserPassword} className="p-6 space-y-3.5">
              {createError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{createError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Pick Employee from Roster (Optional)
                </label>
                <select
                  value={selectedEmpId}
                  onChange={(e) => handleSelectEmployeePreset(e.target.value)}
                  className="w-full min-h-[42px] px-3 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                >
                  <option value="">— Select employee to auto-fill —</option>
                  {employees.map((emp) => (
                    <option key={emp.employeeId} value={emp.employeeId}>
                      {emp.employeeId} · {emp.name}
                      {emp.mobile ? ` (${emp.mobile})` : ' (no mobile)'}
                      {emp.authUid ? ' [Linked]' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    value={createName}
                    maxLength={LIMITS.nameMax}
                    onChange={(e) => setCreateName(e.target.value)}
                    placeholder="e.g. Suhel F."
                    className="w-full min-h-[42px] px-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Employee Code
                  </label>
                  <input
                    type="text"
                    value={createEmpId}
                    maxLength={LIMITS.empIdMax}
                    onChange={(e) => setCreateEmpId(e.target.value.toUpperCase())}
                    placeholder="e.g. 02"
                    className="w-full min-h-[42px] px-3 text-sm font-mono border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mobile Number (Login ID, 10 digits)
                </label>
                <input
                  type="tel"
                  inputMode="tel"
                  value={createMobile}
                  onChange={(e) => {
                    setCreateMobile(e.target.value);
                    if (createError) setCreateError(null);
                  }}
                  placeholder="9876543210"
                  className="w-full min-h-[44px] px-3 text-sm font-mono border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                  required={!createEmail.trim()}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Password (min {MIN_PASSWORD_LENGTH} characters)
                </label>
                <div className="relative">
                  <input
                    type={createShowPw ? 'text' : 'password'}
                    minLength={MIN_PASSWORD_LENGTH}
                    value={createPassword}
                    onChange={(e) => setCreatePassword(e.target.value)}
                    placeholder="Feed initial password for this mobile"
                    className="w-full min-h-[44px] pl-3 pr-11 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setCreateShowPw((v) => !v)}
                    aria-label={createShowPw ? 'Hide password' : 'Show password'}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-500 hover:text-slate-900 absolute right-1 top-1/2 -translate-y-1/2 cursor-pointer"
                  >
                    {createShowPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Employees can change and keep their own password anytime under{' '}
                  <strong>Employee Portal → Profile → Change Password</strong>.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Email (Optional)
                  </label>
                  <input
                    type="email"
                    value={createEmail}
                    maxLength={LIMITS.emailMax}
                    onChange={(e) => setCreateEmail(e.target.value)}
                    placeholder="Optional"
                    className="w-full min-h-[42px] px-3 text-sm border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Role</label>
                  <select
                    value={createRole}
                    onChange={(e) => setCreateRole(e.target.value as UserRole)}
                    className="w-full min-h-[42px] px-3 text-sm border border-slate-300 rounded-xl bg-white"
                  >
                    <option value="employee">Employee</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={createActive}
                  onChange={(e) => setCreateActive(e.target.checked)}
                  className="w-4 h-4 accent-[#232F3E]"
                />
                Account is active
              </label>

              <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-2.5 leading-snug">
                Secured by Firebase Authentication. Passwords are hashed by Firebase and are{' '}
                <strong>never saved as plain text</strong> in Firestore. Your admin session remains signed in.
              </p>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="min-h-[42px] px-4 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="min-h-[42px] px-5 rounded-xl bg-[#FF9900] hover:bg-[#e68a00] disabled:opacity-60 text-[#131921] text-sm font-bold cursor-pointer"
                >
                  {creating ? 'Creating...' : 'Create Login'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADMIN RESET PASSWORD MODAL */}
      {resetTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 bg-[#232F3E] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#FF9900]" />
                <h3 className="text-base font-bold">
                  Set Password · {resetTarget.employeeId || resetTarget.displayName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAdminResetPassword} className="p-6 space-y-4">
              {resetError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{resetError}</span>
                </div>
              )}
              <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1">
                <p>
                  <strong>User:</strong> {resetTarget.displayName || '—'}
                </p>
                <p>
                  <strong>Mobile Login ID:</strong>{' '}
                  <span className="font-mono">
                    {resetTarget.mobile ? formatMobile(resetTarget.mobile) : '—'}
                  </span>
                </p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  New Password (min {MIN_PASSWORD_LENGTH} characters)
                </label>
                <div className="relative">
                  <input
                    type={resetShowPw ? 'text' : 'password'}
                    minLength={MIN_PASSWORD_LENGTH}
                    value={resetPassword}
                    onChange={(e) => setResetPassword(e.target.value)}
                    placeholder="Enter new password"
                    className="w-full min-h-[44px] pl-3 pr-11 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setResetShowPw((v) => !v)}
                    aria-label={resetShowPw ? 'Hide password' : 'Show password'}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-500 hover:text-slate-900 absolute right-1 top-1/2 -translate-y-1/2 cursor-pointer"
                  >
                    {resetShowPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5 leading-snug">
                  Note: Employees can also change their own password inside{' '}
                  <strong>Employee Portal → Profile → Change Password</strong>.
                </p>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="min-h-[42px] px-4 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={resetting}
                  className="min-h-[42px] px-5 rounded-xl bg-[#232F3E] hover:bg-[#131921] disabled:opacity-60 text-white text-sm font-bold cursor-pointer"
                >
                  {resetting ? 'Updating...' : 'Update Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* LINK / EDIT EXISTING UID MODAL */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 bg-[#232F3E] text-white flex items-center justify-between">
              <h3 className="text-base font-bold">
                {isNew ? 'Link Firebase Auth Account' : 'Edit User Account'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-3.5">
              {formError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{formError}</span>
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Firebase Auth UID
                </label>
                <input
                  type="text"
                  value={uid}
                  disabled={!isNew}
                  maxLength={128}
                  placeholder="e.g. L75QgtyIgqPgpkeQfYFwYlCTL3G3"
                  onChange={(e) => {
                    setUid(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  className="w-full min-h-[42px] px-3 text-sm font-mono border border-slate-300 rounded-xl disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                  required
                />
                {isNew && (
                  <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                    Copy the exact User UID from <strong>Firebase Console → Authentication → Users</strong>{' '}
                    (letters, numbers, hyphens, or underscores only — no dots or spaces). Or use{' '}
                    <strong>Add User / Password</strong> to create a new login directly.
                  </p>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {role === 'employee' ? 'Email (Optional)' : 'Email'}
                  </label>
                  <input
                    type="email"
                    value={email}
                    maxLength={LIMITS.emailMax}
                    placeholder={role === 'employee' ? 'Optional if mobile set' : 'admin@company.com'}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full min-h-[42px] px-3 text-sm border border-slate-300 rounded-xl"
                    required={role === 'admin'}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Display Name</label>
                  <input
                    type="text"
                    value={displayName}
                    maxLength={LIMITS.nameMax}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full min-h-[42px] px-3 text-sm border border-slate-300 rounded-xl"
                    required
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Role</label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as UserRole)}
                    className="w-full min-h-[42px] px-3 text-sm border border-slate-300 rounded-xl bg-white"
                  >
                    <option value="employee">Employee</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {role === 'admin' ? 'Admin ID' : 'Employee ID'}
                  </label>
                  {role === 'admin' ? (
                    <input
                      type="text"
                      value={adminId}
                      onChange={(e) => setAdminId(e.target.value)}
                      placeholder="ADMIN001"
                      className="w-full min-h-[42px] px-3 text-sm font-mono border border-slate-300 rounded-xl"
                    />
                  ) : (
                    <input
                      type="text"
                      value={employeeId}
                      onChange={(e) => setEmployeeId(e.target.value)}
                      placeholder="01"
                      className="w-full min-h-[42px] px-3 text-sm font-mono border border-slate-300 rounded-xl"
                    />
                  )}
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mobile (10 digits, optional)
                </label>
                <input
                  type="tel"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  className="w-full min-h-[42px] px-3 text-sm font-mono border border-slate-300 rounded-xl"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="w-4 h-4 accent-[#232F3E]"
                />
                Account is active
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[40px] px-4 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[40px] px-5 rounded-xl bg-[#FF9900] hover:bg-[#e68a00] text-[#131921] text-sm font-bold cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
