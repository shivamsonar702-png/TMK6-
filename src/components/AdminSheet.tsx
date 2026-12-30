import {
  Check,
  Cloud,
  Copy,
  LogIn,
  LogOut,
  Pencil,
  ShieldCheck,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { addAdminUser, fetchAdmins, removeAdminUser } from '../lib/attendanceService';
import { formatUserFriendlyError } from '../lib/firebase';
import {
  buildStaffProfile,
  formatMobileDisplay,
  normalizeMobileNumber,
  validateStaffProfileInput,
} from '../lib/staffAuth';
import {
  AdminUserRecord,
  FIELD_LIMITS,
  PRIMARY_ADMIN_EMAIL,
  STAFF_ROLES,
  StaffProfile,
  StaffRole,
} from '../types/attendance';

interface AdminSheetProps {
  open: boolean;
  onClose: () => void;
  profile: StaffProfile;
  onUpdateProfile: (profile: StaffProfile) => void;
  isGoogleSignedIn: boolean;
  isCloudAdmin: boolean;
  userEmail: string | null;
  userUid: string | null;
  authLoading: boolean;
  localPendingCounts: { employees: number; attendance: number };
  onGoogleSignIn: () => void;
  onGoogleSignOut: () => void;
  onSyncLocalToCloud: () => Promise<void>;
  onFullLogOut: () => void;
}

export function AdminSheet({
  open,
  onClose,
  profile,
  onUpdateProfile,
  isGoogleSignedIn,
  isCloudAdmin,
  userEmail,
  userUid,
  authLoading,
  localPendingCounts,
  onGoogleSignIn,
  onGoogleSignOut,
  onSyncLocalToCloud,
  onFullLogOut,
}: AdminSheetProps) {
  const [editingProfile, setEditingProfile] = useState(false);
  const [editMobile, setEditMobile] = useState(profile.mobile);
  const [editName, setEditName] = useState(profile.name);
  const [editRole, setEditRole] = useState<StaffRole>(profile.role);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [admins, setAdmins] = useState<AdminUserRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncingLocal, setSyncingLocal] = useState(false);
  const [newUid, setNewUid] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    setEditingProfile(false);
    setEditMobile(profile.mobile);
    setEditName(profile.name);
    setEditRole(profile.role);
    setProfileError(null);
    setError(null);

    if (!isCloudAdmin) {
      setAdmins([]);
      return;
    }

    setLoading(true);
    fetchAdmins()
      .then((rows) => setAdmins(rows))
      .catch((err) => setError(formatUserFriendlyError(err)))
      .finally(() => setLoading(false));
  }, [open, isCloudAdmin, profile.mobile, profile.name, profile.role]);

  if (!open) return null;

  const handleSaveProfile = (e: FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    const err = validateStaffProfileInput({
      mobile: editMobile,
      name: editName,
      role: editRole,
    });
    if (err) {
      setProfileError(err);
      return;
    }
    onUpdateProfile(
      buildStaffProfile({
        mobile: editMobile,
        name: editName,
        role: editRole,
      }),
    );
    setEditingProfile(false);
  };

  const handleCopyUid = async () => {
    if (!userUid) return;
    try {
      await navigator.clipboard.writeText(userUid);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore
    }
  };

  const handleAddAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await addAdminUser(newUid, newLabel);
      setNewUid('');
      setNewLabel('');
      const rows = await fetchAdmins();
      setAdmins(rows);
    } catch (err) {
      setError(formatUserFriendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveAdmin = async (uid: string) => {
    setError(null);
    try {
      await removeAdminUser(uid);
      setAdmins((prev) => prev.filter((a) => a.uid !== uid));
    } catch (err) {
      setError(formatUserFriendlyError(err));
    }
  };

  const handleUploadLocal = async () => {
    setError(null);
    setSyncingLocal(true);
    try {
      await onSyncLocalToCloud();
    } catch (err) {
      setError(formatUserFriendlyError(err));
    } finally {
      setSyncingLocal(false);
    }
  };

  const hasLocalData = localPendingCounts.employees > 0 || localPendingCounts.attendance > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-sheet-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl max-h-[90vh] flex flex-col border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-3" />

        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-amber-600" aria-hidden="true" />
            <h2 id="account-sheet-title" className="text-lg font-bold text-slate-900">
              Your Profile &amp; Sync
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-xl cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-6">
          {/* Staff Profile Card */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
            {!editingProfile ? (
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-500">Logged in as</p>
                  <p className="text-base font-bold text-slate-900 truncate mt-0.5">
                    {profile.name}
                  </p>
                  <p className="text-sm text-slate-600 mt-0.5 tabular-nums">
                    {formatMobileDisplay(profile.mobile)}
                    <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                    <span className="font-semibold text-slate-800">{profile.role}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingProfile(true)}
                  className="min-h-[38px] inline-flex items-center gap-1.5 px-3 text-xs font-semibold bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer shrink-0"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit
                </button>
              </div>
            ) : (
              <form onSubmit={handleSaveProfile} className="space-y-3">
                {profileError && (
                  <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                    {profileError}
                  </p>
                )}
                <div>
                  <label htmlFor="edit-profile-mobile" className="block text-xs font-semibold text-slate-700 mb-1">
                    Mobile Number
                  </label>
                  <input
                    id="edit-profile-mobile"
                    type="tel"
                    inputMode="numeric"
                    value={editMobile}
                    onChange={(e) => setEditMobile(normalizeMobileNumber(e.target.value))}
                    maxLength={10}
                    required
                    className="w-full min-h-[44px] px-3 font-mono text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                <div>
                  <label htmlFor="edit-profile-name" className="block text-xs font-semibold text-slate-700 mb-1">
                    Full Name
                  </label>
                  <input
                    id="edit-profile-name"
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    maxLength={FIELD_LIMITS.nameMax}
                    required
                    className="w-full min-h-[44px] px-3 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                <div>
                  <label htmlFor="edit-profile-role" className="block text-xs font-semibold text-slate-700 mb-1">
                    Role
                  </label>
                  <select
                    id="edit-profile-role"
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value as StaffRole)}
                    className="w-full min-h-[44px] px-3 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    {STAFF_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setEditingProfile(false)}
                    className="flex-1 min-h-[42px] bg-white border border-slate-300 text-slate-800 text-xs font-semibold rounded-xl cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="flex-1 min-h-[42px] bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl cursor-pointer"
                  >
                    Save Profile
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Cloud Sync Section */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Cloud className="w-4 h-4 text-slate-700" aria-hidden="true" />
              <h3 className="text-sm font-bold text-slate-900">Cloud Sync (Optional)</h3>
            </div>

            {!isGoogleSignedIn ? (
              <div className="p-4 bg-white border border-slate-200 rounded-xl space-y-3">
                <p className="text-xs text-slate-600 leading-relaxed">
                  Right now attendance is saved safely on this phone. Sign in with an authorized
                  Google admin account to sync records across all devices.
                </p>
                <button
                  type="button"
                  onClick={onGoogleSignIn}
                  disabled={authLoading}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold rounded-xl cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  {authLoading ? 'Connecting...' : 'Sign in with Google'}
                </button>
              </div>
            ) : !isCloudAdmin ? (
              <div className="p-4 bg-amber-50/70 border border-amber-200 rounded-xl space-y-3">
                <p className="text-xs text-slate-700 leading-relaxed">
                  Signed in as <span className="font-semibold">{userEmail}</span>, which is not yet
                  authorized for shared cloud data. You can keep working in device mode or share
                  your ID with the primary admin ({PRIMARY_ADMIN_EMAIL}).
                </p>
                {userUid && (
                  <div className="flex items-center gap-2">
                    <code className="flex-1 font-mono text-xs text-slate-800 truncate bg-white border border-amber-200 rounded-lg px-2.5 py-2">
                      {userUid}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopyUid}
                      className="min-h-[38px] inline-flex items-center gap-1 px-3 text-xs font-semibold bg-white border border-slate-300 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  onClick={onGoogleSignOut}
                  className="text-xs font-semibold text-slate-700 hover:text-slate-900 underline cursor-pointer"
                >
                  Disconnect Google account
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-emerald-800">Cloud Sync Active</p>
                      <p className="text-sm font-bold text-slate-900 truncate">{userEmail}</p>
                    </div>
                    <button
                      type="button"
                      onClick={onGoogleSignOut}
                      className="min-h-[36px] px-3 text-xs font-semibold text-slate-700 bg-white border border-emerald-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Disconnect
                    </button>
                  </div>
                  {userUid && (
                    <div className="flex items-center gap-2 pt-2 border-t border-emerald-200/70">
                      <span className="text-xs text-slate-600 shrink-0">User ID:</span>
                      <code className="flex-1 font-mono text-xs text-slate-700 truncate">
                        {userUid}
                      </code>
                      <button
                        type="button"
                        onClick={handleCopyUid}
                        className="min-h-[34px] inline-flex items-center gap-1 px-2.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        {copied ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  )}
                </div>

                {hasLocalData && (
                  <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-between gap-3">
                    <p className="text-xs text-amber-900">
                      Found {localPendingCounts.employees} local employees &amp;{' '}
                      {localPendingCounts.attendance} attendance records on this device.
                    </p>
                    <button
                      type="button"
                      onClick={handleUploadLocal}
                      disabled={syncingLocal}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3 bg-slate-900 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      {syncingLocal ? 'Syncing...' : 'Upload'}
                    </button>
                  </div>
                )}

                {/* Co-Admins Management */}
                <div>
                  <h4 className="text-sm font-bold text-slate-900 mb-1">Authorized Co-Admins</h4>
                  <p className="text-xs text-slate-500 mb-3">
                    Primary admin: <span className="font-mono">{PRIMARY_ADMIN_EMAIL}</span>. Add
                    another manager&apos;s User ID below to share cloud sync.
                  </p>

                  {error && (
                    <div className="mb-3 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                      {error}
                    </div>
                  )}

                  <form onSubmit={handleAddAdmin} className="space-y-2.5 mb-3">
                    <input
                      type="text"
                      placeholder="Manager label (e.g. Night Shift Incharge)"
                      value={newLabel}
                      onChange={(e) => setNewLabel(e.target.value)}
                      maxLength={FIELD_LIMITS.adminLabelMax}
                      required
                      className="w-full min-h-[44px] px-3.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        placeholder="Firebase User ID"
                        value={newUid}
                        onChange={(e) => setNewUid(e.target.value)}
                        maxLength={FIELD_LIMITS.uidMax}
                        required
                        className="flex-1 min-h-[44px] px-3.5 font-mono text-xs sm:text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                      <button
                        type="submit"
                        disabled={saving}
                        className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <UserPlus className="w-4 h-4" />
                        Add
                      </button>
                    </div>
                  </form>

                  {loading ? (
                    <p className="text-xs text-slate-500 py-1">Loading admin list...</p>
                  ) : admins.length === 0 ? (
                    <p className="text-xs text-slate-500 py-1">No additional co-admins added yet.</p>
                  ) : (
                    <ul className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                      {admins.map((admin) => (
                        <li
                          key={admin.uid}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-white"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 truncate">{admin.label}</p>
                            <p className="font-mono text-[11px] text-slate-500 truncate">{admin.uid}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveAdmin(admin.uid)}
                            aria-label={`Remove ${admin.label}`}
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center text-red-600 hover:bg-red-50 rounded-lg cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="p-4 border-t border-slate-200 bg-slate-50">
          <button
            type="button"
            onClick={() => {
              onClose();
              onFullLogOut();
            }}
            className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-5 bg-white hover:bg-red-50 text-red-700 border border-red-200 text-sm font-semibold rounded-xl transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Log Out / Switch User
          </button>
        </div>
      </div>
    </div>
  );
}
