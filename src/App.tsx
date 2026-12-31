import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdminAttendanceView } from './components/admin/AdminAttendanceView';
import { AdminAuditLogsView } from './components/admin/AdminAuditLogsView';
import { AdminDashboardView } from './components/admin/AdminDashboardView';
import { AdminEmployeesView } from './components/admin/AdminEmployeesView';
import { AdminLeavesView } from './components/admin/AdminLeavesView';
import { AdminQrDeskView } from './components/admin/AdminQrDeskView';
import { AdminQueriesView } from './components/admin/AdminQueriesView';
import { AdminReportsView } from './components/admin/AdminReportsView';
import { AdminSettingsView } from './components/admin/AdminSettingsView';
import { AdminShell } from './components/admin/AdminShell';
import { AdminShiftsView } from './components/admin/AdminShiftsView';
import { AdminUsersView } from './components/admin/AdminUsersView';
import { AdminLoginPage } from './components/AdminLoginPage';
import { EmployeePortal } from './components/employee/EmployeePortal';
import { EmployeeLoginPage } from './components/EmployeeLoginPage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PortalSelectorPage } from './components/PortalSelectorPage';
import { auth, formatUserFriendlyError } from './lib/firebase';
import {
  calculateAttendancePercentage,
  getCurrentMonthIso,
  getTodayIso,
  parsePortalRoute,
  PortalRoute,
} from './lib/workforce';
import {
  fetchAttendanceByMonth,
  fetchMyAttendance,
  ResolvedSessionRole,
  resolveSessionRole,
  seedInitialTMK6Data,
  subscribeAllEmployeeQueries,
  subscribeAllLeaveRequests,
  subscribeDailyAttendance,
  subscribeEmployees,
  subscribeMyEmployeeQueries,
  subscribeMyLeaveRequests,
  subscribeMyShiftSchedules,
  subscribeQrAttendanceConfig,
  subscribeShiftSchedulesByRange,
  subscribeShifts,
} from './lib/workforceService';
import {
  AdminDashboardCounts,
  AdminNavTab,
  AttendanceDoc,
  EmployeeDoc,
  EmployeeQueryDoc,
  LeaveRequestDoc,
  QrAttendanceConfigDoc,
  ShiftDoc,
  ShiftScheduleDoc,
} from './types/workforce';

interface ToastState {
  type: 'success' | 'error';
  message: string;
}

export default function App() {
  const [portalRoute, setPortalRoute] = useState<PortalRoute>(() =>
    parsePortalRoute(window.location.pathname),
  );
  const routeRef = useRef<PortalRoute>(portalRoute);
  routeRef.current = portalRoute;

  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [sessionRole, setSessionRole] = useState<ResolvedSessionRole | null>(null);
  const [roleChecking, setRoleChecking] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Shared / Admin state
  const [adminTab, setAdminTab] = useState<AdminNavTab>('dashboard');
  const [selectedDate, setSelectedDate] = useState(getTodayIso());
  const [shifts, setShifts] = useState<ShiftDoc[]>([]);
  const [employees, setEmployees] = useState<EmployeeDoc[]>([]);
  const [dailyAttendance, setDailyAttendance] = useState<Record<string, AttendanceDoc>>({});
  const [dailySchedules, setDailySchedules] = useState<Record<string, ShiftScheduleDoc>>({});
  const [monthlyAttendance, setMonthlyAttendance] = useState<AttendanceDoc[]>([]);
  const [allLeaves, setAllLeaves] = useState<LeaveRequestDoc[]>([]);
  const [allQueries, setAllQueries] = useState<EmployeeQueryDoc[]>([]);
  const [qrConfig, setQrConfig] = useState<QrAttendanceConfigDoc | null>(null);
  const [seeding, setSeeding] = useState(false);

  // Employee self-scoped state
  const [myAttendance, setMyAttendance] = useState<AttendanceDoc[]>([]);
  const [myLeaves, setMyLeaves] = useState<LeaveRequestDoc[]>([]);
  const [mySchedules, setMySchedules] = useState<Record<string, ShiftScheduleDoc>>({});
  const [myQueries, setMyQueries] = useState<EmployeeQueryDoc[]>([]);
  const [showWelcomePopup, setShowWelcomePopup] = useState(false);

  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
  }, []);

  const navigatePortal = useCallback((next: PortalRoute, replace = false) => {
    const targetPath = next === 'home' ? '/' : `/${next}`;
    if (window.location.pathname !== targetPath) {
      if (replace) {
        window.history.replaceState({}, '', targetPath);
      } else {
        window.history.pushState({}, '', targetPath);
      }
    }
    routeRef.current = next;
    setPortalRoute(next);
    setLoginError(null);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const next = parsePortalRoute(window.location.pathname);
      routeRef.current = next;
      setPortalRoute(next);
      setLoginError(null);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (portalRoute === 'admin') {
      document.title = 'Admin Portal — Amazon Now TMK6';
    } else if (portalRoute === 'employee') {
      document.title = 'Employee Portal — Amazon Now TMK6';
    } else {
      document.title = 'Amazon Now – TMK6 Employee Management Portal';
    }
  }, [portalRoute]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const verifyCurrentSession = useCallback(
    async (user: User | null, routeOverride?: PortalRoute) => {
      if (!user) {
        setSessionRole(null);
        setRoleChecking(false);
        return;
      }

      const activeRoute = routeOverride ?? routeRef.current;
      setRoleChecking(true);
      try {
        const resolved = await resolveSessionRole(user.uid);
        if (!resolved.role) {
          setLoginError(
            'This account does not have an assigned Admin or Employee role in TMK6 yet. Contact your administrator.',
          );
          setSessionRole(null);
          await signOut(auth);
          return;
        }
        if (!resolved.active) {
          setLoginError('This account has been deactivated. Contact your TMK6 administrator.');
          setSessionRole(null);
          await signOut(auth);
          return;
        }

        // Strict separation between Admin Portal (/admin) and Employee Portal (/employee)
        if (activeRoute === 'admin' && resolved.role !== 'admin') {
          setLoginError(
            'Access denied: This is the Admin Portal. Please sign in at the Employee Portal.',
          );
          setSessionRole(null);
          await signOut(auth);
          return;
        }
        if (activeRoute === 'employee' && resolved.role !== 'employee') {
          setLoginError(
            'This account is an administrator. Please sign in at the Admin Portal.',
          );
          setSessionRole(null);
          await signOut(auth);
          return;
        }

        setLoginError(null);
        setSessionRole(resolved);
        if (activeRoute === 'home') {
          navigatePortal(resolved.role === 'admin' ? 'admin' : 'employee', true);
        }
      } catch (err) {
        setLoginError(formatUserFriendlyError(err));
        setSessionRole(null);
        await signOut(auth);
      } finally {
        setRoleChecking(false);
      }
    },
    [navigatePortal],
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
      void verifyCurrentSession(user);
    });
    return unsub;
  }, [verifyCurrentSession]);

  // Admin subscriptions
  useEffect(() => {
    if (!authUser || sessionRole?.role !== 'admin') {
      setShifts([]);
      setEmployees([]);
      setAllLeaves([]);
      setAllQueries([]);
      setQrConfig(null);
      setDailyAttendance({});
      setDailySchedules({});
      setMonthlyAttendance([]);
      return;
    }

    const onSubError = (err: Error) => showToast('error', formatUserFriendlyError(err));
    const unsubShifts = subscribeShifts(setShifts, onSubError);
    const unsubEmployees = subscribeEmployees(setEmployees, onSubError);
    const unsubLeaves = subscribeAllLeaveRequests(setAllLeaves, onSubError);
    const unsubQueries = subscribeAllEmployeeQueries(setAllQueries, onSubError);
    const unsubQr = subscribeQrAttendanceConfig(setQrConfig, onSubError);

    void fetchAttendanceByMonth(getCurrentMonthIso())
      .then(setMonthlyAttendance)
      .catch(onSubError);

    return () => {
      unsubShifts();
      unsubEmployees();
      unsubLeaves();
      unsubQueries();
      unsubQr();
    };
  }, [authUser, sessionRole?.role, showToast]);

  // Admin daily attendance & shift schedule subscription synced to selectedDate
  useEffect(() => {
    if (!authUser || sessionRole?.role !== 'admin') return;
    const onSubError = (err: Error) => showToast('error', formatUserFriendlyError(err));
    const unsubDaily = subscribeDailyAttendance(selectedDate, setDailyAttendance, onSubError);
    const unsubSched = subscribeShiftSchedulesByRange(
      selectedDate,
      selectedDate,
      setDailySchedules,
      onSubError,
    );
    return () => {
      unsubDaily();
      unsubSched();
    };
  }, [authUser, sessionRole?.role, selectedDate, showToast]);

  const refreshMyAttendance = useCallback(async () => {
    if (!authUser || sessionRole?.role !== 'employee') return;
    try {
      const rows = await fetchMyAttendance(authUser.uid);
      setMyAttendance(rows);
    } catch (err) {
      showToast('error', formatUserFriendlyError(err));
    }
  }, [authUser, sessionRole?.role, showToast]);

  // Employee self-scoped subscriptions
  useEffect(() => {
    if (!authUser || sessionRole?.role !== 'employee') {
      setMyAttendance([]);
      setMyLeaves([]);
      setMySchedules({});
      setMyQueries([]);
      setShowWelcomePopup(false);
      return;
    }

    const onSubError = (err: Error) => showToast('error', formatUserFriendlyError(err));
    const unsubShifts = subscribeShifts(setShifts, onSubError);
    const unsubMyLeaves = subscribeMyLeaveRequests(authUser.uid, setMyLeaves, onSubError);
    const unsubMySchedules = subscribeMyShiftSchedules(authUser.uid, setMySchedules, onSubError);
    const unsubMyQueries = subscribeMyEmployeeQueries(authUser.uid, setMyQueries, onSubError);
    const unsubQr = subscribeQrAttendanceConfig(setQrConfig, onSubError);

    void fetchMyAttendance(authUser.uid)
      .then(setMyAttendance)
      .catch(onSubError);

    return () => {
      unsubShifts();
      unsubMyLeaves();
      unsubMySchedules();
      unsubMyQueries();
      unsubQr();
    };
  }, [authUser, sessionRole?.role, showToast]);

  const handleLogout = async (targetRoute: PortalRoute) => {
    try {
      await signOut(auth);
      setSessionRole(null);
      setLoginError(null);
      setAdminTab('dashboard');
      navigatePortal(targetRoute, true);
    } catch (err) {
      showToast('error', formatUserFriendlyError(err));
    }
  };

  const handleSeedInitialData = async () => {
    setSeeding(true);
    try {
      const result = await seedInitialTMK6Data();
      const total = result.shiftsAdded + result.employeesAdded + result.settingsAdded;
      if (total === 0) {
        showToast('success', 'Starter TMK6 shifts, employees (01–03), and settings are already set up.');
      } else {
        showToast(
          'success',
          `Seeded ${result.shiftsAdded} shift(s), ${result.employeesAdded} employee(s), and ${result.settingsAdded} setting(s).`,
        );
      }
    } catch (err) {
      showToast('error', formatUserFriendlyError(err));
    } finally {
      setSeeding(false);
    }
  };

  const dashboardCounts: AdminDashboardCounts = useMemo(() => {
    const activeEmployees = employees.filter((e) => e.status === 'active');
    let present = 0;
    let absent = 0;
    let weekoff = 0;
    let notMarked = 0;

    activeEmployees.forEach((emp) => {
      const rec = dailyAttendance[emp.employeeId];
      if (!rec) notMarked += 1;
      else if (rec.status === 'Present') present += 1;
      else if (rec.status === 'Absent') absent += 1;
      else if (rec.status === 'Weekoff') weekoff += 1;
    });

    const mPresent = monthlyAttendance.filter((r) => r.status === 'Present').length;
    const mAbsent = monthlyAttendance.filter((r) => r.status === 'Absent').length;

    return {
      totalEmployees: employees.length,
      activeEmployees: activeEmployees.length,
      present,
      absent,
      weekoff,
      notMarked,
      monthlyAttendancePct: calculateAttendancePercentage(mPresent, mAbsent),
    };
  }, [employees, dailyAttendance, monthlyAttendance]);

  const pendingLeaves = useMemo(
    () => allLeaves.filter((l) => l.status === 'Pending'),
    [allLeaves],
  );

  const openQueries = useMemo(
    () => allQueries.filter((q) => q.status !== 'Resolved'),
    [allQueries],
  );

  const renderContent = () => {
    if (!authReady || roleChecking) {
      return (
        <div className="min-h-screen bg-[#131921] flex flex-col items-center justify-center p-4 text-white">
          <div className="w-12 h-12 rounded-xl bg-[#FF9900] text-[#131921] font-display font-extrabold text-2xl flex items-center justify-center mb-4">
            A
          </div>
          <p className="text-sm font-medium text-slate-300">Verifying secure Firebase session...</p>
        </div>
      );
    }

    // Authenticated Admin on Admin Portal
    if (authUser && sessionRole?.role === 'admin') {
      if (portalRoute === 'employee') {
        return (
          <EmployeeLoginPage
            externalError="You are signed in as an Admin. Please use the Admin Portal."
            onClearExternalError={() => setLoginError(null)}
            onAuthComplete={async () => {
              await verifyCurrentSession(auth.currentUser, 'employee');
            }}
            onGoHome={() => navigatePortal('home')}
            onGoAdminPortal={() => navigatePortal('admin')}
          />
        );
      }

      return (
        <AdminShell
          activeTab={adminTab}
          onSelectTab={setAdminTab}
          userEmail={authUser.email || ''}
          pendingLeavesCount={pendingLeaves.length}
          openQueriesCount={openQueries.length}
          onLogout={() => void handleLogout('admin')}
        >
          {adminTab === 'dashboard' && (
            <AdminDashboardView
              todayDate={selectedDate}
              counts={dashboardCounts}
              employees={employees}
              shifts={shifts}
              pendingLeaves={pendingLeaves}
              seeding={seeding}
              onSeedInitialData={handleSeedInitialData}
              onNavigate={setAdminTab}
            />
          )}
          {adminTab === 'employees' && (
            <AdminEmployeesView
              employees={employees}
              shifts={shifts}
              seeding={seeding}
              onSeedInitialData={handleSeedInitialData}
              onToast={showToast}
            />
          )}
          {adminTab === 'attendance' && (
            <AdminAttendanceView
              selectedDate={selectedDate}
              onDateChange={setSelectedDate}
              employees={employees}
              shifts={shifts}
              dailyRecords={dailyAttendance}
              dailySchedules={dailySchedules}
              onToast={showToast}
            />
          )}
          {adminTab === 'qr-desk' && (
            <AdminQrDeskView
              qrConfig={qrConfig}
              todayDate={selectedDate}
              employees={employees}
              dailyRecords={dailyAttendance}
              onToast={showToast}
            />
          )}
          {adminTab === 'shifts' && (
            <AdminShiftsView employees={employees} shifts={shifts} onToast={showToast} />
          )}
          {adminTab === 'leaves' && <AdminLeavesView requests={allLeaves} onToast={showToast} />}
          {adminTab === 'queries' && <AdminQueriesView queries={allQueries} onToast={showToast} />}
          {adminTab === 'daily-reports' && (
            <AdminReportsView mode="daily" employees={employees} onToast={showToast} />
          )}
          {adminTab === 'monthly-reports' && (
            <AdminReportsView mode="monthly" employees={employees} onToast={showToast} />
          )}
          {adminTab === 'users' && <AdminUsersView employees={employees} onToast={showToast} />}
          {adminTab === 'audit-logs' && <AdminAuditLogsView onToast={showToast} />}
          {adminTab === 'settings' && <AdminSettingsView shifts={shifts} onToast={showToast} />}
        </AdminShell>
      );
    }

    // Authenticated Employee on Employee Portal
    if (authUser && sessionRole?.role === 'employee' && sessionRole.userDoc) {
      if (portalRoute === 'admin') {
        return (
          <AdminLoginPage
            externalError="Access denied: You are signed in as an Employee. Please use the Employee Portal."
            onClearExternalError={() => setLoginError(null)}
            onAuthComplete={async () => {
              await verifyCurrentSession(auth.currentUser, 'admin');
            }}
            onGoHome={() => navigatePortal('home')}
            onGoEmployeePortal={() => navigatePortal('employee')}
          />
        );
      }

      return (
        <EmployeePortal
          userAccount={sessionRole.userDoc}
          employeeDoc={sessionRole.employeeDoc}
          shifts={shifts}
          myAttendance={myAttendance}
          myLeaves={myLeaves}
          mySchedules={mySchedules}
          myQueries={myQueries}
          qrConfig={qrConfig}
          showWelcomePopup={showWelcomePopup}
          onDismissWelcome={() => setShowWelcomePopup(false)}
          onRefreshAttendance={refreshMyAttendance}
          onLogout={() => void handleLogout('employee')}
          onToast={showToast}
        />
      );
    }

    // Signed out — strictly separate portal routes
    if (portalRoute === 'admin') {
      return (
        <AdminLoginPage
          externalError={loginError}
          onClearExternalError={() => setLoginError(null)}
          onAuthComplete={async () => {
            await verifyCurrentSession(auth.currentUser, 'admin');
          }}
          onGoHome={() => navigatePortal('home')}
          onGoEmployeePortal={() => navigatePortal('employee')}
        />
      );
    }

    if (portalRoute === 'employee') {
      return (
        <EmployeeLoginPage
          externalError={loginError}
          onClearExternalError={() => setLoginError(null)}
          onAuthComplete={async () => {
            setShowWelcomePopup(true);
            await verifyCurrentSession(auth.currentUser, 'employee');
          }}
          onGoHome={() => navigatePortal('home')}
          onGoAdminPortal={() => navigatePortal('admin')}
        />
      );
    }

    return <PortalSelectorPage onSelectPortal={(route) => navigatePortal(route)} />;
  };

  return (
    <ErrorBoundary>
      {renderContent()}

      {/* Global Toast */}
      {toast && (
        <div
          role={toast.type === 'error' ? 'alert' : 'status'}
          className={`fixed top-4 right-4 z-[60] max-w-sm rounded-xl border px-4 py-3 shadow-lg flex items-start gap-2.5 text-sm print:hidden ${
            toast.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span className="flex-1">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="p-0.5 opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </ErrorBoundary>
  );
}
