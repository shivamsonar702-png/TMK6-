import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildEmployeeRenumberPlan,
  calculateAttendancePercentage,
  calculatePunchMinutes,
  calculatePunchStatus,
  computeConsecutiveAbsentDays,
  formatCopyableAttendanceReport,
  formatUserVisibleEmail,
  generateNextEmployeeId,
  getDayAndMonthLabels,
  getEmployeeMascot,
  getMonthGrid,
  getWeekDates,
  INITIAL_EMPLOYEES_SEED,
  isSyntheticMobileEmail,
  makeShiftScheduleDocId,
  makeUniqueAttendanceDocId,
  mobileToAuthEmail,
  normalizeAttendanceStatus,
  normalizeMobile,
  parsePortalRoute,
  resolveEmployeeShiftForDate,
  shiftCrossesMidnight,
  shiftWeekAnchor,
  summarizeAttendanceByEmployee,
  validateEmployeeQueryInput,
  validateLeaveDateRange,
  validateMobilePasswordProvisionInput,
  validateUserAccountInput,
} from './workforce';
import { AttendanceDoc, EmployeeDoc, ShiftDoc, ShiftScheduleDoc } from '../types/workforce';

test('generateNextEmployeeId produces sequential 01, 02, 03 series', () => {
  assert.equal(generateNextEmployeeId([]), '01');
  assert.equal(generateNextEmployeeId(['01', '02']), '03');
  assert.equal(generateNextEmployeeId(['01', '09']), '10');
  assert.equal(generateNextEmployeeId(['TMK6-9315', 'EMP001']), '01');
  assert.equal(INITIAL_EMPLOYEES_SEED.length, 3);
  assert.equal(INITIAL_EMPLOYEES_SEED[0].employeeId, '01');
  assert.equal(INITIAL_EMPLOYEES_SEED[0].name, 'Shivam Sonar');
  assert.equal(INITIAL_EMPLOYEES_SEED[1].employeeId, '02');
  assert.equal(INITIAL_EMPLOYEES_SEED[1].name, 'Suhel F.');
  assert.equal(INITIAL_EMPLOYEES_SEED[2].employeeId, '03');
  assert.equal(INITIAL_EMPLOYEES_SEED[2].name, 'Aditya Sharma');
});

test('buildEmployeeRenumberPlan maps legacy employee codes to 01, 02, ...', () => {
  const base: Omit<EmployeeDoc, 'employeeId' | 'name' | 'joiningDate'> = {
    mobile: '',
    email: '',
    designation: 'Shift Incharge',
    shiftId: 'SHIFT_DAY',
    shiftName: 'Day',
    status: 'active',
    authUid: '',
    createdBy: 'admin',
    updatedBy: 'admin',
    createdAt: null,
    updatedAt: null,
  };
  const plan = buildEmployeeRenumberPlan([
    { ...base, employeeId: 'TMK6-9315', name: 'Shivam', joiningDate: '2026-01-01' },
    { ...base, employeeId: 'TMK6-8443', name: 'Suhel', joiningDate: '2026-01-02' },
    { ...base, employeeId: '03', name: 'Aditya', joiningDate: '2026-01-03' },
  ]);
  assert.equal(plan.length, 2);
  assert.deepEqual(
    plan.map((p) => `${p.oldId}->${p.newId}`),
    ['TMK6-9315->01', 'TMK6-8443->02'],
  );
});

test('makeUniqueAttendanceDocId and status normalization prevent duplicates', () => {
  assert.equal(makeUniqueAttendanceDocId('emp001', '2026-12-29'), 'EMP001_2026-12-29');
  assert.equal(normalizeAttendanceStatus('Week Off'), 'Weekoff');
  assert.equal(normalizeAttendanceStatus('Weekoff'), 'Weekoff');
  assert.equal(normalizeAttendanceStatus('Absent'), 'Absent');
  assert.equal(normalizeAttendanceStatus('Present'), 'Present');
});

test('calculateAttendancePercentage handles zero and excludes weekoffs', () => {
  assert.equal(calculateAttendancePercentage(0, 0), 0);
  assert.equal(calculateAttendancePercentage(18, 2), 90);
  assert.equal(calculateAttendancePercentage(1, 2), 33.3);
});

test('shiftCrossesMidnight detects overnight shifts accurately', () => {
  assert.equal(shiftCrossesMidnight('22:00', '06:00'), true);
  assert.equal(shiftCrossesMidnight('09:00', '18:00'), false);
});

test('getDayAndMonthLabels and getMonthGrid compute valid calendar metadata', () => {
  const labels = getDayAndMonthLabels('2026-12-29');
  assert.equal(labels.dayName, 'Tuesday');
  assert.match(labels.monthName, /December/);

  const grid = getMonthGrid('2026-12');
  const dayCells = grid.filter((c) => c !== null);
  assert.equal(dayCells.length, 31);
  assert.equal(dayCells[0]?.date, '2026-12-01');
});

test('validateLeaveDateRange enforces chronological dates and reason length', () => {
  assert.match(validateLeaveDateRange('2026-12-30', '2026-12-28', 'Family function') ?? '', /earlier/);
  assert.match(validateLeaveDateRange('2026-12-28', '2026-12-29', 'No') ?? '', /3 and 500/);
  assert.equal(validateLeaveDateRange('2026-12-28', '2026-12-29', 'Medical checkup'), null);
});

test('summarizeAttendanceByEmployee and copyable report format cleanly', () => {
  const emps: EmployeeDoc[] = [
    {
      employeeId: 'EMP001',
      name: 'Shivam Sonar',
      mobile: '9876543210',
      email: 'a@b.com',
      designation: 'Sr. Shift Incharge',
      shiftId: 'SHIFT_DAY',
      shiftName: 'Day',
      joiningDate: '2026-01-01',
      status: 'active',
      authUid: 'u1',
      createdBy: 'admin',
      updatedBy: 'admin',
      createdAt: null,
      updatedAt: null,
    },
  ];
  const recs: AttendanceDoc[] = [
    {
      id: 'EMP001_2026-12-01',
      employeeId: 'EMP001',
      employeeUid: 'u1',
      employeeName: 'Shivam Sonar',
      designation: 'Sr. Shift Incharge',
      date: '2026-12-01',
      month: '2026-12',
      status: 'Present',
      shiftId: 'SHIFT_DAY',
      shiftName: 'Day',
      markedBy: 'admin',
      markedByEmail: 'admin@tmk6.in',
      createdAt: null,
      updatedAt: null,
    },
    {
      id: 'EMP001_2026-12-02',
      employeeId: 'EMP001',
      employeeUid: 'u1',
      employeeName: 'Shivam Sonar',
      designation: 'Sr. Shift Incharge',
      date: '2026-12-02',
      month: '2026-12',
      status: 'Weekoff',
      shiftId: 'SHIFT_DAY',
      shiftName: 'Day',
      markedBy: 'admin',
      markedByEmail: 'admin@tmk6.in',
      createdAt: null,
      updatedAt: null,
    },
  ];

  const summary = summarizeAttendanceByEmployee(recs, emps);
  assert.equal(summary.length, 1);
  assert.equal(summary[0].present, 1);
  assert.equal(summary[0].weekoff, 1);
  assert.equal(summary[0].attendancePct, 100);

  const text = formatCopyableAttendanceReport({
    title: 'Amazon Now TMK6 Report',
    subtitle: '2026-12-01',
    rows: [
      {
        employeeId: 'EMP001',
        employeeName: 'Shivam Sonar',
        designation: 'Sr. Shift Incharge',
        status: 'Present',
        shiftName: 'Day',
      },
    ],
  });
  assert.match(text, /EMP001 \| Shivam Sonar/);
  assert.equal(normalizeMobile('+91 98765-43210'), '9876543210');
});

test('validateUserAccountInput rejects invalid UIDs with dots and validates fields', () => {
  assert.match(
    validateUserAccountInput({
      uid: 'Ketan.N',
      email: 'ketan@tmk6.in',
      displayName: 'Ketan N',
      mobile: '',
      role: 'employee',
      employeeId: 'EMP004',
    }) ?? '',
    /Firebase Auth UID/,
  );
  assert.match(
    validateUserAccountInput({
      uid: 'abc123UID456',
      email: 'ketan@tmk6.in',
      displayName: 'Ketan N',
      mobile: '12345',
      role: 'employee',
      employeeId: 'EMP004',
    }) ?? '',
    /10 digits/,
  );
  assert.equal(
    validateUserAccountInput({
      uid: 'L75QgtyIgqPgpkeQfYFwYlCTL3G3',
      email: 'ketan@tmk6.in',
      displayName: 'Ketan N',
      mobile: '+91 98765 43210',
      role: 'employee',
      employeeId: 'EMP004',
    }),
    null,
  );
});

test('mobileToAuthEmail derives deterministic auth identifiers and hides synthetic emails', () => {
  const derived = mobileToAuthEmail('+91 98765 43210');
  assert.equal(derived, '9876543210@mobile.amazontmk6.in');
  assert.equal(mobileToAuthEmail('12345'), '');
  assert.equal(isSyntheticMobileEmail(derived), true);
  assert.equal(isSyntheticMobileEmail('real@company.com'), false);
  assert.equal(formatUserVisibleEmail(derived), 'Mobile login only');
  assert.equal(formatUserVisibleEmail(''), 'Mobile login only');
  assert.equal(formatUserVisibleEmail('real@company.com'), 'real@company.com');
});

test('validateMobilePasswordProvisionInput enforces mobile/optional email and 6-char password', () => {
  assert.match(
    validateMobilePasswordProvisionInput({
      displayName: 'Suhel F.',
      mobile: '',
      email: '',
      password: 'password123',
    }) ?? '',
    /10-digit mobile/,
  );
  assert.match(
    validateMobilePasswordProvisionInput({
      displayName: 'Suhel F.',
      mobile: '9876543210',
      password: '123',
    }) ?? '',
    /at least 6/,
  );
  assert.equal(
    validateMobilePasswordProvisionInput({
      displayName: 'Suhel F.',
      mobile: '+91 98765 43210',
      employeeId: '02',
      password: 'pass12',
    }),
    null,
  );
});

test('parsePortalRoute separates home, admin, and employee portals cleanly', () => {
  assert.equal(parsePortalRoute('/'), 'home');
  assert.equal(parsePortalRoute('/admin'), 'admin');
  assert.equal(parsePortalRoute('/admin/'), 'admin');
  assert.equal(parsePortalRoute('/ADMIN/dashboard'), 'admin');
  assert.equal(parsePortalRoute('/employee'), 'employee');
  assert.equal(parsePortalRoute('/employee/profile'), 'employee');
  assert.equal(parsePortalRoute('/unknown'), 'home');
});

test('getEmployeeMascot assigns deterministic funny characters to every employee ID', () => {
  const m1 = getEmployeeMascot('01');
  const m2 = getEmployeeMascot('02');
  const m3 = getEmployeeMascot('03');
  assert.equal(m1.name, 'Turbo Box');
  assert.notEqual(m1.index, m2.index);
  assert.notEqual(m2.index, m3.index);
  assert.equal(getEmployeeMascot('01').name, getEmployeeMascot('1').name);
  assert.equal(getEmployeeMascot('EMP009').name, getEmployeeMascot('emp009').name);
});

test('punch duration and attendance rules classify 9h+ Present, 4h30m-5h+ Half Day, <4h30m Absent', () => {
  assert.equal(normalizeAttendanceStatus('Half Day'), 'Half Day');
  assert.equal(calculatePunchMinutes('09:00', '18:00'), 540);
  assert.equal(calculatePunchMinutes('09:00', '13:30'), 270);
  assert.equal(calculatePunchMinutes('22:00', '07:00'), 540);
  assert.equal(calculatePunchStatus(540), 'Present');
  assert.equal(calculatePunchStatus(600), 'Present');
  assert.equal(calculatePunchStatus(270), 'Half Day');
  assert.equal(calculatePunchStatus(300), 'Half Day');
  assert.equal(calculatePunchStatus(539), 'Half Day');
  assert.equal(calculatePunchStatus(269), 'Absent');
  assert.equal(calculatePunchStatus(0), 'Absent');
  assert.equal(calculateAttendancePercentage(1, 0, 1), 75);
});

test('computeConsecutiveAbsentDays detects 3-day inactivity risk and respects joiningDate/weekoffs', () => {
  const makeRec = (date: string, status: AttendanceDoc['status']): AttendanceDoc => ({
    id: `01_${date}`,
    employeeId: '01',
    employeeUid: 'u1',
    employeeName: 'Test',
    designation: 'Shift Incharge',
    date,
    month: date.slice(0, 7),
    status,
    shiftId: 'SHIFT_DAY',
    shiftName: 'Day',
    markedBy: 'u1',
    markedByEmail: '',
    createdAt: null,
    updatedAt: null,
  });

  // Brand-new employee joined today has 0 absent days
  assert.equal(
    computeConsecutiveAbsentDays({ records: [], todayIso: '2026-12-29', joiningDate: '2026-12-29' })
      .consecutiveAbsent,
    0,
  );

  // Employee with no punches for 3 completed days -> inactive risk!
  const risk = computeConsecutiveAbsentDays({
    records: [makeRec('2026-12-25', 'Present')],
    todayIso: '2026-12-29',
    joiningDate: '2026-12-01',
  });
  assert.equal(risk.consecutiveAbsent, 3);
  assert.equal(risk.isInactiveRisk, true);

  // Weekoff breaks the streak
  const safe = computeConsecutiveAbsentDays({
    records: [makeRec('2026-12-27', 'Weekoff')],
    todayIso: '2026-12-29',
    joiningDate: '2026-12-01',
  });
  assert.equal(safe.consecutiveAbsent, 1);
  assert.equal(safe.isInactiveRisk, false);
});

test('getWeekDates and resolveEmployeeShiftForDate manage Mon-Sun weekly shift overrides', () => {
  // 2026-12-30 is Wednesday -> week runs Mon 2026-12-28 to Sun 2027-01-03
  const week = getWeekDates('2026-12-30');
  assert.equal(week.length, 7);
  assert.equal(week[0].date, '2026-12-28');
  assert.equal(week[6].date, '2027-01-03');
  assert.equal(shiftWeekAnchor('2026-12-28', 1), '2027-01-04');
  assert.equal(makeShiftScheduleDocId('01', '2026-12-30'), '01_2026-12-30');

  const shifts: ShiftDoc[] = [
    { shiftId: 'SHIFT_DAY', name: 'Day', startTime: '09:00', endTime: '18:00', crossesMidnight: false, active: true, createdBy: 'a', createdAt: null, updatedAt: null },
    { shiftId: 'SHIFT_NIGHT', name: 'Night', startTime: '22:00', endTime: '06:00', crossesMidnight: true, active: true, createdBy: 'a', createdAt: null, updatedAt: null },
  ];
  const schedule: Record<string, ShiftScheduleDoc> = {
    '01_2026-12-30': {
      scheduleId: '01_2026-12-30',
      employeeId: '01',
      employeeUid: 'u1',
      employeeName: 'Shivam',
      date: '2026-12-30',
      shiftId: 'SHIFT_NIGHT',
      shiftName: 'Night',
      startTime: '22:00',
      endTime: '06:00',
      assignedBy: 'admin',
      createdAt: null,
      updatedAt: null,
    },
    '01_2027-01-03': {
      scheduleId: '01_2027-01-03',
      employeeId: '01',
      employeeUid: 'u1',
      employeeName: 'Shivam',
      date: '2027-01-03',
      shiftId: 'WEEKOFF',
      shiftName: 'Weekoff',
      startTime: '',
      endTime: '',
      assignedBy: 'admin',
      createdAt: null,
      updatedAt: null,
    },
  };

  const emp = { employeeId: '01', shiftId: 'SHIFT_DAY', shiftName: 'Day' };
  const fallback = resolveEmployeeShiftForDate({ employee: emp, date: '2026-12-28', schedulesByKey: schedule, shifts });
  assert.equal(fallback.shiftName, 'Day');
  assert.equal(fallback.isOverride, false);
  assert.equal(fallback.startTime, '09:00');

  const override = resolveEmployeeShiftForDate({ employee: emp, date: '2026-12-30', schedulesByKey: schedule, shifts });
  assert.equal(override.shiftName, 'Night');
  assert.equal(override.isOverride, true);
  assert.equal(override.isWeekoff, false);

  const weekoff = resolveEmployeeShiftForDate({ employee: emp, date: '2027-01-03', schedulesByKey: schedule, shifts });
  assert.equal(weekoff.isWeekoff, true);
  assert.equal(weekoff.shiftName, 'Weekoff');
});

test('validateEmployeeQueryInput enforces category, subject, and message boundaries', () => {
  assert.match(
    validateEmployeeQueryInput({ category: 'Invalid', subject: 'Hello', message: 'Need help please' }) ?? '',
    /category/,
  );
  assert.match(
    validateEmployeeQueryInput({ category: 'Punch Issue', subject: 'Hi', message: 'Need help please' }) ?? '',
    /Subject/,
  );
  assert.match(
    validateEmployeeQueryInput({ category: 'Punch Issue', subject: 'Punch out error', message: 'No' }) ?? '',
    /Message/,
  );
  assert.equal(
    validateEmployeeQueryInput({
      category: 'Shift Timing',
      subject: 'Need morning shift on Friday',
      message: 'Please update my shift timing for Friday if possible.',
    }),
    null,
  );
});
