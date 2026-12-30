import { Pencil, Plus, Search, Trash2, Users, X } from 'lucide-react';
import { FormEvent, useMemo, useState } from 'react';
import { validateEmployeeInput } from '../lib/attendanceService';
import { formatUserFriendlyError } from '../lib/firebase';
import { formatMobileDisplay, normalizeMobileNumber } from '../lib/staffAuth';
import { normalizeEmployeeId } from '../lib/time';
import {
  DEFAULT_STAFF_ROLE,
  DEPARTMENT_PRESETS,
  Employee,
  EmployeeFormInput,
  FIELD_LIMITS,
  SHIFT_PRESETS,
  STAFF_ROLES,
} from '../types/attendance';

interface EmployeesViewProps {
  employees: Employee[];
  loading: boolean;
  onAddEmployee: (input: EmployeeFormInput) => Promise<void>;
  onUpdateEmployee: (
    employeeId: string,
    updates: Pick<EmployeeFormInput, 'name' | 'role' | 'phone' | 'department' | 'shift'>,
  ) => Promise<void>;
  onDeleteEmployee: (employeeId: string, alsoDeleteAttendance: boolean) => Promise<void>;
  onToast: (message: string, tone: 'success' | 'error') => void;
}

const EMPTY_FORM: EmployeeFormInput = {
  employeeId: '',
  name: '',
  role: DEFAULT_STAFF_ROLE,
  phone: '',
  department: 'Picking',
  shift: 'Day',
};

export function EmployeesView({
  employees,
  loading,
  onAddEmployee,
  onUpdateEmployee,
  onDeleteEmployee,
  onToast,
}: EmployeesViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('All');
  const [departmentFilter, setDepartmentFilter] = useState('All');

  const [formOpen, setFormOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [form, setForm] = useState<EmployeeFormInput>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Employee | null>(null);
  const [deleteWithHistory, setDeleteWithHistory] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const departments = useMemo(() => {
    const set = new Set<string>();
    employees.forEach((e) => e.department && set.add(e.department));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [employees]);

  const filteredEmployees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return employees.filter((emp) => {
      const empRole = emp.role || DEFAULT_STAFF_ROLE;
      if (roleFilter !== 'All' && empRole !== roleFilter) {
        return false;
      }
      if (departmentFilter !== 'All' && emp.department !== departmentFilter) {
        return false;
      }
      if (!q) return true;
      return (
        emp.employeeId.toLowerCase().includes(q) ||
        emp.name.toLowerCase().includes(q) ||
        empRole.toLowerCase().includes(q) ||
        (emp.phone ?? '').includes(q) ||
        emp.department.toLowerCase().includes(q) ||
        emp.shift.toLowerCase().includes(q)
      );
    });
  }, [employees, searchQuery, roleFilter, departmentFilter]);

  const openAddModal = () => {
    setEditingEmployee(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setFormOpen(true);
  };

  const openEditModal = (emp: Employee) => {
    setEditingEmployee(emp);
    setForm({
      employeeId: emp.employeeId,
      name: emp.name,
      role: emp.role || DEFAULT_STAFF_ROLE,
      phone: emp.phone || '',
      department: emp.department,
      shift: emp.shift,
    });
    setFormError(null);
    setFormOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const validationError = validateEmployeeInput(form);
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setSaving(true);
    try {
      if (editingEmployee) {
        await onUpdateEmployee(editingEmployee.employeeId, {
          name: form.name,
          role: form.role,
          phone: form.phone,
          department: form.department,
          shift: form.shift,
        });
        onToast(`Updated ${form.name.trim()}`, 'success');
      } else {
        await onAddEmployee(form);
        onToast(`Added ${form.name.trim()} (${normalizeEmployeeId(form.employeeId)})`, 'success');
      }
      setFormOpen(false);
    } catch (err) {
      const msg = formatUserFriendlyError(err);
      setFormError(msg);
      onToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onDeleteEmployee(deleteTarget.employeeId, deleteWithHistory);
      onToast(`Deleted ${deleteTarget.name}`, 'success');
      setDeleteTarget(null);
      setDeleteWithHistory(false);
    } catch (err) {
      onToast(formatUserFriendlyError(err), 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight">
            Employees
          </h1>
          <p className="text-sm text-slate-600 mt-0.5 tabular-nums">
            {employees.length} {employees.length === 1 ? 'employee' : 'employees'} in AMAZON TMK6
          </p>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="min-h-[48px] inline-flex items-center justify-center gap-2 px-5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-5 h-5" />
          Add Employee
        </button>
      </div>

      {/* Search & Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
        <div className="relative sm:col-span-6">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            placeholder="Search ID, name, mobile, role, or shift..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full min-h-[46px] pl-10 pr-4 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
        </div>
        <div className="sm:col-span-3">
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            aria-label="Filter by role"
            className="w-full min-h-[46px] px-3.5 text-sm font-medium bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
          >
            <option value="All">All Roles</option>
            {STAFF_ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-3">
          <select
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            aria-label="Filter by department"
            className="w-full min-h-[46px] px-3.5 text-sm font-medium bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
          >
            <option value="All">All Departments</option>
            {departments.map((dept) => (
              <option key={dept} value={dept}>
                {dept}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Roster Table / Mobile Cards */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-14 bg-slate-100 rounded-xl animate-pulse" />
            ))}
          </div>
        ) : employees.length === 0 ? (
          <div className="p-10 text-center">
            <Users className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <h2 className="text-base font-bold text-slate-900 mb-1">No employees added yet</h2>
            <p className="text-sm text-slate-600 mb-5">
              Add your first employee with their ID, name, role, department, and shift.
            </p>
            <button
              type="button"
              onClick={openAddModal}
              className="min-h-[48px] inline-flex items-center gap-2 px-6 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add First Employee
            </button>
          </div>
        ) : filteredEmployees.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-600">
            No employees found matching the current search or filters.
          </div>
        ) : (
          <>
            {/* Mobile cards */}
            <ul className="divide-y divide-slate-200 md:hidden">
              {filteredEmployees.map((emp, idx) => {
                const roleLabel = emp.role || DEFAULT_STAFF_ROLE;
                return (
                  <li key={emp.employeeId} className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-base font-bold text-slate-900 truncate">
                        <span className="font-mono text-xs font-semibold text-slate-400 mr-2 tabular-nums">
                          #{idx + 1}
                        </span>
                        {emp.name}
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        <span className="font-mono font-semibold text-slate-800">
                          {emp.employeeId}
                        </span>
                        <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                        <span>{roleLabel}</span>
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        {emp.department}
                        <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                        {emp.shift}
                        {emp.phone ? (
                          <>
                            <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                            {formatMobileDisplay(emp.phone)}
                          </>
                        ) : null}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(emp)}
                        aria-label={`Edit ${emp.name}`}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-700 hover:bg-slate-100 rounded-xl cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteTarget(emp);
                          setDeleteWithHistory(false);
                        }}
                        aria-label={`Delete ${emp.name}`}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center text-red-600 hover:bg-red-50 rounded-xl cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>

            {/* Desktop table */}
            <table className="hidden md:table w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 pl-5 pr-2 w-12">#</th>
                  <th className="py-3 px-4">Employee ID</th>
                  <th className="py-3 px-4">Full Name</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4">Shift</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredEmployees.map((emp, idx) => (
                  <tr key={emp.employeeId} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 pl-5 pr-2 font-mono text-xs font-semibold text-slate-500 tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-sm font-semibold text-slate-800 whitespace-nowrap">
                      {emp.employeeId}
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="text-sm font-semibold text-slate-900">{emp.name}</p>
                      {emp.phone ? (
                        <p className="font-mono text-xs text-slate-500 tabular-nums">
                          {formatMobileDisplay(emp.phone)}
                        </p>
                      ) : null}
                    </td>
                    <td className="py-3.5 px-4 text-sm text-slate-700 whitespace-nowrap">
                      {emp.role || DEFAULT_STAFF_ROLE}
                    </td>
                    <td className="py-3.5 px-4 text-sm text-slate-600">{emp.department}</td>
                    <td className="py-3.5 px-4 text-sm text-slate-600">{emp.shift}</td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditModal(emp)}
                          className="min-h-[40px] inline-flex items-center gap-1.5 px-3 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteTarget(emp);
                            setDeleteWithHistory(false);
                          }}
                          className="min-h-[40px] inline-flex items-center gap-1.5 px-3 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>

      {/* Add / Edit Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="employee-modal-title"
          onClick={() => !saving && setFormOpen(false)}
        >
          <div
            className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl max-h-[92vh] flex flex-col border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-3" />

            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h2 id="employee-modal-title" className="text-lg font-bold text-slate-900">
                {editingEmployee ? 'Edit Employee' : 'Add Employee'}
              </h2>
              <button
                type="button"
                onClick={() => !saving && setFormOpen(false)}
                aria-label="Close"
                className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-xl cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4">
              {formError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700"
                >
                  {formError}
                </div>
              )}

              <div>
                <label
                  htmlFor="emp-id"
                  className="block text-sm font-semibold text-slate-700 mb-1.5"
                >
                  Employee ID
                </label>
                <input
                  id="emp-id"
                  type="text"
                  placeholder="e.g. TMK6-101"
                  value={form.employeeId}
                  onChange={(e) => setForm((f) => ({ ...f, employeeId: e.target.value }))}
                  disabled={Boolean(editingEmployee)}
                  maxLength={FIELD_LIMITS.employeeIdMax}
                  required
                  className="w-full min-h-[48px] px-3.5 font-mono text-sm uppercase bg-white disabled:bg-slate-100 disabled:text-slate-500 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
                {editingEmployee && (
                  <p className="text-xs text-slate-500 mt-1">
                    Employee ID is locked to keep attendance history linked.
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="emp-name"
                  className="block text-sm font-semibold text-slate-700 mb-1.5"
                >
                  Full Name
                </label>
                <input
                  id="emp-name"
                  type="text"
                  placeholder="e.g. Rahul Sharma"
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  maxLength={FIELD_LIMITS.nameMax}
                  required
                  className="w-full min-h-[48px] px-3.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label
                  htmlFor="emp-phone"
                  className="block text-sm font-semibold text-slate-700 mb-1.5"
                >
                  Mobile Number <span className="font-normal text-slate-400">(optional)</span>
                </label>
                <input
                  id="emp-phone"
                  type="tel"
                  inputMode="numeric"
                  placeholder="10-digit mobile number"
                  value={form.phone}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, phone: normalizeMobileNumber(e.target.value) }))
                  }
                  maxLength={10}
                  className="w-full min-h-[48px] px-3.5 font-mono text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <fieldset>
                <legend className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Role
                </legend>
                <div className="grid grid-cols-2 gap-2">
                  {STAFF_ROLES.map((roleOption) => {
                    const selected = form.role === roleOption;
                    return (
                      <button
                        key={roleOption}
                        type="button"
                        onClick={() => setForm((f) => ({ ...f, role: roleOption }))}
                        aria-pressed={selected}
                        className={`min-h-[44px] px-3 text-xs sm:text-sm font-semibold rounded-xl border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {roleOption}
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <div>
                <label
                  htmlFor="emp-dept"
                  className="block text-sm font-semibold text-slate-700 mb-1.5"
                >
                  Department
                </label>
                <input
                  id="emp-dept"
                  type="text"
                  placeholder="e.g. Outbound"
                  value={form.department}
                  onChange={(e) => setForm((f) => ({ ...f, department: e.target.value }))}
                  maxLength={FIELD_LIMITS.departmentMax}
                  required
                  className="w-full min-h-[48px] px-3.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 mb-2"
                />
                <div className="flex flex-wrap gap-1.5">
                  {DEPARTMENT_PRESETS.map((dept) => (
                    <button
                      key={dept}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, department: dept }))}
                      className={`min-h-[34px] px-2.5 text-xs font-semibold rounded-lg border cursor-pointer transition-colors ${
                        form.department === dept
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {dept}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="emp-shift"
                  className="block text-sm font-semibold text-slate-700 mb-1.5"
                >
                  Shift
                </label>
                <input
                  id="emp-shift"
                  type="text"
                  placeholder="e.g. Night (10 PM - 6 AM)"
                  value={form.shift}
                  onChange={(e) => setForm((f) => ({ ...f, shift: e.target.value }))}
                  maxLength={FIELD_LIMITS.shiftMax}
                  required
                  className="w-full min-h-[48px] px-3.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 mb-2"
                />
                <div className="flex flex-wrap gap-1.5">
                  {SHIFT_PRESETS.map((shift) => (
                    <button
                      key={shift}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, shift }))}
                      className={`min-h-[34px] px-2.5 text-xs font-semibold rounded-lg border cursor-pointer transition-colors ${
                        form.shift === shift
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {shift}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  disabled={saving}
                  className="flex-1 min-h-[48px] px-4 bg-white border border-slate-300 hover:bg-slate-50 text-slate-900 text-sm font-semibold rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 min-h-[48px] px-4 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold rounded-xl cursor-pointer"
                >
                  {saving
                    ? 'Saving...'
                    : editingEmployee
                      ? 'Save Changes'
                      : 'Add Employee'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-modal-title"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <div
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="delete-modal-title" className="text-lg font-bold text-slate-900">
              Delete Employee?
            </h2>
            <p className="text-sm text-slate-600">
              Remove <span className="font-semibold text-slate-900">{deleteTarget.name}</span> (
              <span className="font-mono">{deleteTarget.employeeId}</span>) from the active
              employee list?
            </p>
            <label className="flex items-start gap-3 p-3 bg-slate-50 border border-slate-200 rounded-xl cursor-pointer">
              <input
                type="checkbox"
                checked={deleteWithHistory}
                onChange={(e) => setDeleteWithHistory(e.target.checked)}
                className="mt-0.5 w-5 h-5 rounded accent-red-600"
              />
              <span className="text-xs sm:text-sm text-slate-700">
                Also permanently delete this employee&apos;s past attendance records.
              </span>
            </label>
            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                className="flex-1 min-h-[48px] px-4 bg-white border border-slate-300 hover:bg-slate-50 text-slate-900 text-sm font-semibold rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="flex-1 min-h-[48px] px-4 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-sm font-semibold rounded-xl cursor-pointer"
              >
                {deleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
