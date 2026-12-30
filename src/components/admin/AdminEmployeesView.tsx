import { sendPasswordResetEmail } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowUpDown,
  Database,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  Plus,
  Search,
  ToggleLeft,
  ToggleRight,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { FormEvent, useMemo, useState } from 'react';
import {
  AccountStatus,
  DESIGNATION_OPTIONS,
  EmployeeDoc,
  EmployeeFormData,
  ShiftDoc,
} from '../../types/workforce';
import { auth, formatUserFriendlyError } from '../../lib/firebase';
import {
  buildEmployeeRenumberPlan,
  formatMobile,
  generateNextEmployeeId,
  getTodayIso,
  isSyntheticMobileEmail,
  MIN_PASSWORD_LENGTH,
  mobileToAuthEmail,
} from '../../lib/workforce';
import {
  createEmployeeDoc,
  deleteEmployeeDoc,
  provisionEmployeeLogin,
  renumberAllEmployeesToSeries,
  setEmployeeStatusViaFunction,
  updateEmployeeDoc,
} from '../../lib/workforceService';
import { EmployeeMascot } from '../EmployeeMascot';
import { AccountStatusBadge } from '../PortalBadges';

interface AdminEmployeesViewProps {
  employees: EmployeeDoc[];
  shifts: ShiftDoc[];
  seeding: boolean;
  onSeedInitialData: () => Promise<void>;
  onToast: (type: 'success' | 'error', message: string) => void;
}

const EMPTY_FORM: EmployeeFormData = {
  employeeId: '01',
  name: '',
  mobile: '',
  email: '',
  designation: 'Shift Incharge',
  shiftId: 'SHIFT_DAY',
  shiftName: 'Day',
  joiningDate: getTodayIso(),
  status: 'active',
};

export function AdminEmployeesView({
  employees,
  shifts,
  seeding,
  onSeedInitialData,
  onToast,
}: AdminEmployeesViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AccountStatus>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<EmployeeFormData>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  // Create Login Modal
  const [loginTarget, setLoginTarget] = useState<EmployeeDoc | null>(null);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginShowPw, setLoginShowPw] = useState(false);
  const [provisioning, setProvisioning] = useState(false);

  // Renumber to 01, 02, 03... Modal
  const [renumberModalOpen, setRenumberModalOpen] = useState(false);
  const [renumbering, setRenumbering] = useState(false);

  // Delete Employee Modal
  const [deleteTarget, setDeleteTarget] = useState<EmployeeDoc | null>(null);
  const [deleteUserLink, setDeleteUserLink] = useState(true);
  const [deleteHistory, setDeleteHistory] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const renumberPlan = useMemo(() => buildEmployeeRenumberPlan(employees), [employees]);

  const activeShifts = shifts.length > 0 ? shifts : [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((emp) => {
      if (statusFilter !== 'all' && emp.status !== statusFilter) return false;
      if (!q) return true;
      return (
        emp.employeeId.toLowerCase().includes(q) ||
        emp.name.toLowerCase().includes(q) ||
        emp.mobile.includes(q) ||
        emp.designation.toLowerCase().includes(q) ||
        emp.email.toLowerCase().includes(q)
      );
    });
  }, [employees, search, statusFilter]);

  const openAddModal = () => {
    const nextId = generateNextEmployeeId(employees.map((e) => e.employeeId));
    const defaultShift = activeShifts[0];
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      employeeId: nextId,
      shiftId: defaultShift?.shiftId ?? 'SHIFT_DAY',
      shiftName: defaultShift?.name ?? 'Day',
      joiningDate: getTodayIso(),
    });
    setModalOpen(true);
  };

  const openEditModal = (emp: EmployeeDoc) => {
    setEditingId(emp.employeeId);
    setForm({
      employeeId: emp.employeeId,
      name: emp.name,
      mobile: emp.mobile,
      email: emp.email,
      designation: emp.designation,
      shiftId: emp.shiftId,
      shiftName: emp.shiftName,
      joiningDate: emp.joiningDate || getTodayIso(),
      status: emp.status,
    });
    setModalOpen(true);
  };

  const handleSaveEmployee = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const matchedShift = activeShifts.find((s) => s.shiftId === form.shiftId);
      const payload: EmployeeFormData = {
        ...form,
        shiftName: matchedShift?.name ?? form.shiftName ?? 'Day',
      };
      if (editingId) {
        const { employeeId: _omit, ...updates } = payload;
        void _omit;
        await updateEmployeeDoc(editingId, updates);
        onToast('success', `Updated ${editingId} – ${payload.name}.`);
      } else {
        await createEmployeeDoc(payload);
        onToast('success', `Added ${payload.employeeId} – ${payload.name}.`);
      }
      setModalOpen(false);
    } catch (err) {
      onToast('error', formatUserFriendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  const openDeleteModal = (emp: EmployeeDoc) => {
    setDeleteTarget(emp);
    setDeleteUserLink(true);
    setDeleteHistory(false);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await deleteEmployeeDoc({
        employee: deleteTarget,
        deleteUserLink,
        deleteHistory,
      });
      const extras: string[] = [];
      if (res.usersDeleted > 0) extras.push(`${res.usersDeleted} login link removed`);
      if (res.attendanceDeleted > 0) extras.push(`${res.attendanceDeleted} attendance deleted`);
      if (res.leavesDeleted > 0) extras.push(`${res.leavesDeleted} leave requests deleted`);
      onToast(
        'success',
        `Deleted ${deleteTarget.employeeId} – ${deleteTarget.name}${extras.length ? ` (${extras.join(', ')})` : ''}.`,
      );
      setDeleteTarget(null);
      if (editingId === deleteTarget.employeeId) {
        setModalOpen(false);
      }
    } catch (err) {
      onToast('error', formatUserFriendlyError(err));
    } finally {
      setDeleting(false);
    }
  };

  const handleToggleActive = async (emp: EmployeeDoc) => {
    const nextActive = emp.status !== 'active';
    try {
      if (emp.authUid) {
        try {
          await setEmployeeStatusViaFunction(emp.employeeId, nextActive);
          onToast('success', `${emp.employeeId} marked ${nextActive ? 'active' : 'inactive'} (Auth synced).`);
          return;
        } catch {
          // Fall back to Firestore update when Cloud Functions are not yet deployed
        }
      }
      await updateEmployeeDoc(emp.employeeId, {
        name: emp.name,
        mobile: emp.mobile,
        email: emp.email,
        designation: emp.designation,
        shiftId: emp.shiftId,
        shiftName: emp.shiftName,
        joiningDate: emp.joiningDate,
        status: nextActive ? 'active' : 'inactive',
      });
      onToast(
        'success',
        `${emp.employeeId} marked ${nextActive ? 'active' : 'inactive'}.`,
      );
    } catch (err) {
      onToast('error', formatUserFriendlyError(err));
    }
  };

  const handleSendReset = async (emp: EmployeeDoc) => {
    if (!emp.email || isSyntheticMobileEmail(emp.email)) {
      onToast(
        'error',
        `Add an optional real email address for ${emp.employeeId} before sending a password reset email.`,
      );
      return;
    }
    try {
      await sendPasswordResetEmail(auth, emp.email);
      onToast('success', `Password reset email sent to ${emp.email}.`);
    } catch (err) {
      onToast('error', formatUserFriendlyError(err));
    }
  };

  const handleProvisionLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (!loginTarget) return;
    const optionalEmail = loginEmail.trim().toLowerCase();
    const resolvedAuthEmail = optionalEmail || mobileToAuthEmail(loginTarget.mobile);
    if (!resolvedAuthEmail) {
      onToast(
        'error',
        `Add a 10-digit mobile number (or optional email) on employee ${loginTarget.employeeId} first.`,
      );
      return;
    }
    if (loginPassword.length < MIN_PASSWORD_LENGTH) {
      onToast('error', `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    setProvisioning(true);
    try {
      const res = await provisionEmployeeLogin({
        employeeId: loginTarget.employeeId,
        displayName: loginTarget.name,
        mobile: loginTarget.mobile,
        email: optionalEmail,
        password: loginPassword,
        role: 'employee',
        active: loginTarget.status === 'active',
      });
      onToast(
        'success',
        optionalEmail
          ? `Created login for ${res.employeeId} (${res.email}).`
          : `Created mobile login for ${res.employeeId} (${loginTarget.mobile}).`,
      );
      setLoginTarget(null);
      setLoginPassword('');
      setLoginShowPw(false);
    } catch (err) {
      onToast('error', formatUserFriendlyError(err));
    } finally {
      setProvisioning(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
        <div className="flex flex-col sm:flex-row gap-3 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              placeholder="Search by ID, name, mobile, or designation..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full min-h-[44px] pl-10 pr-3.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | AccountStatus)}
            aria-label="Filter employees by status"
            className="min-h-[44px] px-3.5 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
          >
            <option value="all">All Status ({employees.length})</option>
            <option value="active">Active Only</option>
            <option value="inactive">Inactive Only</option>
          </select>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          {renumberPlan.length > 0 && (
            <button
              type="button"
              onClick={() => setRenumberModalOpen(true)}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 border border-amber-300 bg-amber-50 hover:bg-amber-100 text-[#9a5700] text-sm font-bold rounded-xl cursor-pointer"
            >
              <ArrowUpDown className="w-4 h-4" />
              Renumber 01, 02…
            </button>
          )}
          <button
            type="button"
            onClick={openAddModal}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 bg-[#232F3E] hover:bg-[#131921] text-white text-sm font-bold rounded-xl cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Employee
          </button>
        </div>
      </section>

      {/* Empty State with explicit seed */}
      {employees.length === 0 ? (
        <section className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4">
          <div className="mx-auto w-12 h-12 rounded-xl bg-amber-50 text-[#c26d00] flex items-center justify-center">
            <Database className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-900">No employees in roster yet</h3>
            <p className="text-sm text-slate-600 mt-1 max-w-md mx-auto">
              Add your first employee manually, or seed the starter TMK6 roster (Shivam Sonar,
              Suhel F., Aditya Sharma) and default shifts.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => void onSeedInitialData()}
              disabled={seeding}
              className="min-h-[44px] px-5 bg-[#FF9900] hover:bg-[#e68a00] disabled:opacity-60 text-[#131921] text-sm font-bold rounded-xl cursor-pointer"
            >
              {seeding ? 'Seeding...' : 'Seed 01–03 & Shifts'}
            </button>
            <button
              type="button"
              onClick={openAddModal}
              className="min-h-[44px] px-5 border border-slate-300 text-slate-800 hover:bg-slate-50 text-sm font-semibold rounded-xl cursor-pointer"
            >
              Add Manually
            </button>
          </div>
        </section>
      ) : (
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-600">
                  <th className="py-3.5 px-4 font-bold">Employee ID</th>
                  <th className="py-3.5 px-4 font-bold">Full Name</th>
                  <th className="py-3.5 px-4 font-bold">Mobile / Email</th>
                  <th className="py-3.5 px-4 font-bold">Designation</th>
                  <th className="py-3.5 px-4 font-bold">Shift</th>
                  <th className="py-3.5 px-4 font-bold">Status</th>
                  <th className="py-3.5 px-4 font-bold">Login</th>
                  <th className="py-3.5 px-4 font-bold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((emp) => (
                  <tr key={emp.employeeId} className="hover:bg-slate-50/70">
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <EmployeeMascot employeeId={emp.employeeId} size="sm" />
                        <span className="font-mono font-semibold text-[#131921]">
                          {emp.employeeId}
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-slate-900">{emp.name}</p>
                      <p className="text-xs text-slate-500">Joined {emp.joiningDate}</p>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-700">
                      <p className="font-mono">{emp.mobile ? formatMobile(emp.mobile) : '—'}</p>
                      <p className="text-slate-500 truncate max-w-[180px]">{emp.email || 'No email'}</p>
                    </td>
                    <td className="py-3.5 px-4 text-slate-700">{emp.designation}</td>
                    <td className="py-3.5 px-4 font-medium text-slate-800">{emp.shiftName}</td>
                    <td className="py-3.5 px-4">
                      <AccountStatusBadge status={emp.status} />
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      {emp.authUid ? (
                        <span className="font-semibold text-emerald-700">Linked</span>
                      ) : (
                        <span className="text-slate-500">Not created</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(emp)}
                          title="Edit / change employee details"
                          aria-label={`Edit ${emp.employeeId} ${emp.name}`}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setLoginTarget(emp);
                            setLoginEmail(emp.email || '');
                            setLoginPassword('');
                            setLoginShowPw(false);
                          }}
                          title="Create / link employee login"
                          aria-label={`Create login for ${emp.employeeId} ${emp.name}`}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-[#9a5700] hover:bg-amber-100 cursor-pointer"
                        >
                          <UserPlus className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSendReset(emp)}
                          title="Send Firebase password reset email"
                          aria-label={`Send password reset email to ${emp.name}`}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          <Mail className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleActive(emp)}
                          title={emp.status === 'active' ? 'Deactivate employee' : 'Activate employee'}
                          aria-label={emp.status === 'active' ? `Deactivate ${emp.name}` : `Activate ${emp.name}`}
                          className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border cursor-pointer ${
                            emp.status === 'active'
                              ? 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                              : 'border-slate-300 text-slate-500 hover:bg-slate-100'
                          }`}
                        >
                          {emp.status === 'active' ? (
                            <ToggleRight className="w-5 h-5" />
                          ) : (
                            <ToggleLeft className="w-5 h-5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => openDeleteModal(emp)}
                          title="Delete employee"
                          aria-label={`Delete ${emp.employeeId} ${emp.name}`}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-sm text-slate-500">
                      No matching employees found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200">
            <div className="px-6 py-4 bg-[#232F3E] text-white flex items-center justify-between">
              <h3 className="text-lg font-bold">
                {editingId ? `Edit Employee (${editingId})` : 'Add New Employee'}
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
            <form onSubmit={handleSaveEmployee} className="p-6 space-y-4">
              <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <EmployeeMascot employeeId={form.employeeId || '01'} size="lg" showLabel />
                <span className="text-[11px] font-mono font-bold text-slate-500">
                  ID {form.employeeId || '01'} Buddy
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Employee Code (Auto: 01, 02, 03…)
                  </label>
                  <input
                    type="text"
                    value={form.employeeId}
                    disabled={Boolean(editingId)}
                    placeholder="01"
                    onChange={(e) => setForm({ ...form, employeeId: e.target.value.toUpperCase() })}
                    className="w-full min-h-[44px] px-3 text-sm font-mono border border-slate-300 rounded-xl disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Joining Date
                  </label>
                  <input
                    type="date"
                    value={form.joiningDate}
                    onChange={(e) => setForm({ ...form, joiningDate: e.target.value })}
                    className="w-full min-h-[44px] px-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Enter full name"
                  className="w-full min-h-[44px] px-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mobile Number (10 digits)
                  </label>
                  <input
                    type="tel"
                    value={form.mobile}
                    onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                    placeholder="9876543210"
                    className="w-full min-h-[44px] px-3 text-sm font-mono border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Email (Optional)
                  </label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="employee@company.com"
                    className="w-full min-h-[44px] px-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Designation
                  </label>
                  <select
                    value={form.designation}
                    onChange={(e) => setForm({ ...form, designation: e.target.value })}
                    className="w-full min-h-[44px] px-3 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                  >
                    {DESIGNATION_OPTIONS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Shift</label>
                  <select
                    value={form.shiftId}
                    onChange={(e) => {
                      const s = activeShifts.find((sh) => sh.shiftId === e.target.value);
                      setForm({
                        ...form,
                        shiftId: e.target.value,
                        shiftName: s?.name ?? e.target.value,
                      });
                    }}
                    className="w-full min-h-[44px] px-3 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                  >
                    {activeShifts.length === 0 ? (
                      <option value="SHIFT_DAY">Day (default)</option>
                    ) : (
                      activeShifts.map((s) => (
                        <option key={s.shiftId} value={s.shiftId}>
                          {s.name} ({s.startTime}–{s.endTime})
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Account Status
                </label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as AccountStatus })}
                  className="w-full min-h-[44px] px-3 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
                {editingId ? (
                  <button
                    type="button"
                    onClick={() => {
                      const target = employees.find((emp) => emp.employeeId === editingId);
                      if (target) openDeleteModal(target);
                    }}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 text-sm font-semibold cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    Delete
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="min-h-[44px] px-4 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="min-h-[44px] px-5 rounded-xl bg-[#FF9900] hover:bg-[#e68a00] disabled:opacity-60 text-[#131921] text-sm font-bold cursor-pointer"
                  >
                    {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Create Employee'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Employee Login via Cloud Function Modal */}
      {loginTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 bg-[#131921] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#FF9900]" />
                <h3 className="text-base font-bold">Create Login · {loginTarget.employeeId}</h3>
              </div>
              <button
                type="button"
                onClick={() => setLoginTarget(null)}
                aria-label="Close login modal"
                className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleProvisionLogin} className="p-6 space-y-4">
              <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1">
                <p>
                  <strong>Mobile Login ID:</strong>{' '}
                  <span className="font-mono">
                    {loginTarget.mobile ? formatMobile(loginTarget.mobile) : 'Not set — add a 10-digit mobile first'}
                  </span>
                </p>
                <p className="text-slate-500">
                  Creates a real Firebase Authentication login using this mobile number and
                  password. Passwords are never stored in Firestore.
                </p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Email (Optional)
                </label>
                <input
                  type="email"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="Optional — leave blank for mobile-only login"
                  className="w-full min-h-[44px] px-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Password (min {MIN_PASSWORD_LENGTH} characters)
                </label>
                <div className="relative">
                  <input
                    type={loginShowPw ? 'text' : 'password'}
                    minLength={MIN_PASSWORD_LENGTH}
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Set password for mobile login"
                    className="w-full min-h-[44px] pl-3 pr-11 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setLoginShowPw((v) => !v)}
                    aria-label={loginShowPw ? 'Hide password' : 'Show password'}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-500 hover:text-slate-900 absolute right-1 top-1/2 -translate-y-1/2 cursor-pointer"
                  >
                    {loginShowPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setLoginTarget(null)}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={provisioning}
                  className="min-h-[44px] px-5 rounded-xl bg-[#232F3E] hover:bg-[#131921] disabled:opacity-60 text-white text-sm font-bold cursor-pointer"
                >
                  {provisioning ? 'Creating...' : 'Create Secure Login'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Renumber All Employees Modal */}
      {renumberModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white rounded-2xl w-full max-w-md max-h-[85vh] overflow-y-auto shadow-2xl border border-slate-200">
            <div className="px-6 py-4 bg-[#232F3E] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ArrowUpDown className="w-4 h-4 text-[#FF9900]" />
                <h3 className="text-base font-bold">Renumber All to 01, 02, 03…</h3>
              </div>
              <button
                type="button"
                disabled={renumbering}
                onClick={() => setRenumberModalOpen(false)}
                aria-label="Close renumber modal"
                className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-sm text-slate-600 leading-relaxed">
                This will change <strong>{renumberPlan.length}</strong> employee code
                {renumberPlan.length === 1 ? '' : 's'} to start from <strong>01</strong> in order,
                and automatically update their attendance records and linked user accounts.
              </p>
              <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100 text-xs">
                {renumberPlan.map((item) => (
                  <div key={item.oldId} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <span className="truncate font-semibold text-slate-800">
                      {item.employee.name}
                    </span>
                    <span className="font-mono shrink-0 text-slate-600">
                      <span className="text-red-600">{item.oldId}</span>
                      {' → '}
                      <strong className="text-emerald-700">{item.newId}</strong>
                    </span>
                  </div>
                ))}
              </div>
              <div className="flex justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={renumbering}
                  onClick={() => setRenumberModalOpen(false)}
                  className="min-h-[42px] px-4 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={renumbering}
                  onClick={() => {
                    setRenumbering(true);
                    void renumberAllEmployeesToSeries(employees)
                      .then((res) => {
                        onToast(
                          'success',
                          `Renumbered ${res.renamed} employees to 01+ series (${res.attendanceMoved} attendance records & ${res.usersUpdated} user links updated).`,
                        );
                        setRenumberModalOpen(false);
                      })
                      .catch((err) => onToast('error', formatUserFriendlyError(err)))
                      .finally(() => setRenumbering(false));
                  }}
                  className="min-h-[42px] px-5 rounded-xl bg-[#FF9900] hover:bg-[#e68a00] disabled:opacity-60 text-[#131921] text-sm font-bold cursor-pointer"
                >
                  {renumbering ? 'Renumbering...' : 'Confirm Renumber'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Employee Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[55] bg-slate-900/60 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 bg-red-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" />
                <h3 className="text-base font-bold">Delete Employee · {deleteTarget.employeeId}</h3>
              </div>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                aria-label="Close delete modal"
                className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-sm text-slate-700 leading-relaxed">
                Are you sure you want to permanently remove{' '}
                <strong>
                  {deleteTarget.employeeId} – {deleteTarget.name}
                </strong>{' '}
                ({deleteTarget.designation}
                {deleteTarget.mobile ? `, ${formatMobile(deleteTarget.mobile)}` : ''}) from the
                roster?
              </p>

              <div className="space-y-2.5 bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs text-slate-700">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={deleteUserLink}
                    onChange={(e) => setDeleteUserLink(e.target.checked)}
                    className="w-4 h-4 mt-0.5 accent-red-600"
                  />
                  <span>
                    <strong>Remove linked login access</strong> (deletes their role link from User /
                    Password so they can no longer sign into the portal)
                  </span>
                </label>
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={deleteHistory}
                    onChange={(e) => setDeleteHistory(e.target.checked)}
                    className="w-4 h-4 mt-0.5 accent-red-600"
                  />
                  <span>
                    <strong>Also delete attendance &amp; leave history</strong> (leave unchecked to
                    keep past reports intact)
                  </span>
                </label>
              </div>

              <div className="flex justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setDeleteTarget(null)}
                  className="min-h-[42px] px-4 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleConfirmDelete()}
                  className="min-h-[42px] inline-flex items-center gap-1.5 px-5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-sm font-bold cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  {deleting ? 'Deleting...' : 'Delete Employee'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
