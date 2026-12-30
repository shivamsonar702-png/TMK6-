import { Award, CheckCircle2, Copy, Link2, Save, Settings } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { AdminSettingsDoc, PORTAL_NAME, ShiftDoc } from '../../types/workforce';
import { formatUserFriendlyError } from '../../lib/firebase';
import { fetchAdminSettings, saveAdminSettings } from '../../lib/workforceService';

interface AdminSettingsViewProps {
  shifts: ShiftDoc[];
  onToast: (type: 'success' | 'error', message: string) => void;
}

export function AdminSettingsView({ shifts, onToast }: AdminSettingsViewProps) {
  const [form, setForm] = useState<Omit<AdminSettingsDoc, 'updatedBy' | 'updatedAt'>>({
    portalName: PORTAL_NAME,
    facilityCode: 'TMK6',
    defaultShiftId: 'SHIFT_DAY',
    companyAddress: 'Amazon Now Fulfillment Hub – TMK6',
    weekoffPolicy: '1 rotational weekoff per 7 days',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    fetchAdminSettings()
      .then((data) => {
        if (!active) return;
        setForm({
          portalName: data.portalName,
          facilityCode: data.facilityCode,
          defaultShiftId: data.defaultShiftId,
          companyAddress: data.companyAddress,
          weekoffPolicy: data.weekoffPolicy,
        });
      })
      .catch((err) => onToast('error', formatUserFriendlyError(err)))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [onToast]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveAdminSettings(form);
      onToast('success', 'Portal settings saved.');
    } catch (err) {
      onToast('error', formatUserFriendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
      <section className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
        <div className="flex items-center gap-2.5 mb-5">
          <Settings className="w-5 h-5 text-[#232F3E]" />
          <h2 className="text-base font-bold text-slate-900">General Portal Settings</h2>
        </div>

        {loading ? (
          <p className="text-sm text-slate-500">Loading settings...</p>
        ) : (
          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Portal Name</label>
              <input
                type="text"
                value={form.portalName}
                onChange={(e) => setForm({ ...form, portalName: e.target.value })}
                className="w-full min-h-[44px] px-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Facility Code
                </label>
                <input
                  type="text"
                  value={form.facilityCode}
                  onChange={(e) => setForm({ ...form, facilityCode: e.target.value.toUpperCase() })}
                  className="w-full min-h-[44px] px-3 text-sm font-mono border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Default Shift
                </label>
                <select
                  value={form.defaultShiftId}
                  onChange={(e) => setForm({ ...form, defaultShiftId: e.target.value })}
                  className="w-full min-h-[44px] px-3 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
                >
                  {shifts.length === 0 ? (
                    <option value="SHIFT_DAY">Day</option>
                  ) : (
                    shifts.map((s) => (
                      <option key={s.shiftId} value={s.shiftId}>
                        {s.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Facility Address
              </label>
              <input
                type="text"
                value={form.companyAddress}
                onChange={(e) => setForm({ ...form, companyAddress: e.target.value })}
                className="w-full min-h-[44px] px-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Weekoff Policy Note
              </label>
              <textarea
                rows={3}
                value={form.weekoffPolicy}
                onChange={(e) => setForm({ ...form, weekoffPolicy: e.target.value })}
                className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FF9900]"
              />
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 bg-[#232F3E] hover:bg-[#131921] disabled:opacity-60 text-white text-sm font-bold rounded-xl cursor-pointer"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Saving...' : 'Save Settings'}
              </button>
            </div>
          </form>
        )}
      </section>

      <div className="space-y-5">
        {/* Shareable Portal Links */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-3">
          <div className="flex items-center gap-2">
            <Link2 className="w-5 h-5 text-[#232F3E]" />
            <h3 className="text-base font-bold text-slate-900">Separate Portal Links</h3>
          </div>
          <p className="text-xs text-slate-500 leading-relaxed">
            Share the Employee Portal link with staff without exposing the Admin login page.
          </p>
          <div className="space-y-2 text-xs">
            {(['employee', 'admin'] as const).map((portal) => {
              const url = `${window.location.origin}/${portal}`;
              return (
                <div
                  key={portal}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-slate-800 capitalize">{portal} Portal</p>
                    <p className="font-mono text-[11px] text-slate-500 truncate">{url}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard
                        .writeText(url)
                        .then(() => onToast('success', `Copied ${portal} portal link.`))
                        .catch(() => onToast('error', 'Could not copy link.'));
                    }}
                    className="min-h-[34px] px-2.5 inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold shrink-0 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* About Portal Section */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-3">
          <div className="flex items-center gap-2 text-[#FF9900]">
            <Award className="w-5 h-5 text-[#FF9900]" />
            <h3 className="text-base font-bold text-slate-900">About Portal</h3>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            <strong>Amazon Now – TMK6 Employee Management Portal</strong> is a high-performance
            workforce management system designed for tracking daily attendance, shift hours, monthly
            analytics, and secure role-based leave requests.
          </p>
          <div className="pt-2 border-t border-slate-100">
            <p className="text-xs text-slate-500">Created by</p>
            <p className="font-display text-base font-extrabold text-[#131921] mt-0.5">
              SHIVAM SONAR
            </p>
          </div>
        </section>

        {/* Production Setup Checklist */}
        <section className="bg-[#131921] text-white rounded-2xl p-5 sm:p-6 space-y-4">
          <h3 className="text-base font-bold text-[#FF9900]">Production Setup Checklist</h3>
          <p className="text-xs text-slate-300 leading-relaxed">
            Complete these manual steps from <code className="font-mono">DEPLOYMENT_GUIDE.md</code>{' '}
            before rolling out both portals to employees:
          </p>
          <ul className="space-y-3 text-xs text-slate-200">
            {[
              'Enable Email/Password Sign-In in Firebase Console → Authentication.',
              'Create or link the initial admin password and /users/{uid} record.',
              'Deploy standalone /functions/ Cloud Functions on the Firebase Blaze plan.',
              'Deploy firestore.indexes.json and verify composite queries.',
              'Test both Admin and Employee logins end-to-end (verify employee isolation).',
            ].map((step) => (
              <li key={step} className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#FF9900] shrink-0 mt-0.5" />
                <span>{step}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
