import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildEmployeeUpsertFromProfile,
  buildQuickSheetEmployeeInput,
  buildStaffProfile,
  findProfileByMobile,
  formatMobileDisplay,
  generateEmployeeIdFromMobile,
  getFirstName,
  getRoleDefaults,
  isValidStaffRole,
  normalizeMobileNumber,
  upsertSavedProfile,
  validateStaffProfileInput,
} from './staffAuth';
import {
  calculateWorkDuration,
  formatMinutesAsHours,
  getAutoStatusFromMinutes,
} from './time';
import { Employee } from '../types/attendance';

test('normalizeMobileNumber strips non-digits and leading +91 or 0', () => {
  assert.equal(normalizeMobileNumber('+91 98765-43210'), '9876543210');
  assert.equal(normalizeMobileNumber('09876543210'), '9876543210');
  assert.equal(normalizeMobileNumber('98765 43210'), '9876543210');
  assert.equal(normalizeMobileNumber('987654321099'), '9876543210');
});

test('formatMobileDisplay formats 10-digit numbers cleanly', () => {
  assert.equal(formatMobileDisplay('9876543210'), '+91 98765 43210');
  assert.equal(formatMobileDisplay(''), '');
});

test('isValidStaffRole accepts only the four requested roles', () => {
  assert.equal(isValidStaffRole('Picker / Packer'), true);
  assert.equal(isValidStaffRole('Shift Incharge'), true);
  assert.equal(isValidStaffRole('Sr. Shift Incharge'), true);
  assert.equal(isValidStaffRole('Store Manager'), true);
  assert.equal(isValidStaffRole('Admin'), false);
  assert.equal(isValidStaffRole(''), false);
});

test('validateStaffProfileInput enforces mobile -> name -> role order and rules', () => {
  assert.match(
    validateStaffProfileInput({ mobile: '12345', name: 'A', role: 'Store Manager' }) ?? '',
    /10-digit mobile/,
  );
  assert.match(
    validateStaffProfileInput({ mobile: '9876543210', name: '   ', role: 'Store Manager' }) ?? '',
    /name/i,
  );
  assert.match(
    validateStaffProfileInput({ mobile: '9876543210', name: 'Rahul', role: '' }) ?? '',
    /role/i,
  );
  assert.equal(
    validateStaffProfileInput({
      mobile: '9876543210',
      name: 'Rahul Sharma',
      role: 'Shift Incharge',
    }),
    null,
  );
});

test('upsertSavedProfile deduplicates by mobile and puts latest first', () => {
  const first = buildStaffProfile({
    mobile: '9876543210',
    name: 'Rahul',
    role: 'Picker / Packer',
    nowIso: '2026-12-29T00:00:00Z',
  });
  const second = buildStaffProfile({
    mobile: '9123456789',
    name: 'Priya',
    role: 'Store Manager',
    nowIso: '2026-12-29T01:00:00Z',
  });
  const updatedFirst = buildStaffProfile({
    mobile: '9876543210',
    name: 'Rahul Kumar',
    role: 'Shift Incharge',
    nowIso: '2026-12-29T02:00:00Z',
  });

  const list = upsertSavedProfile(upsertSavedProfile([first], second), updatedFirst);
  assert.equal(list.length, 2);
  assert.equal(list[0].mobile, '9876543210');
  assert.equal(list[0].name, 'Rahul Kumar');
  assert.equal(findProfileByMobile(list, '+91 91234 56789')?.name, 'Priya');
  assert.equal(getFirstName('Rahul Kumar'), 'Rahul');
});

test('night shift duration and auto status rules work accurately', () => {
  const night = calculateWorkDuration('22:00', '06:00');
  assert.equal(night.minutes, 480);
  assert.equal(night.crossesMidnight, true);
  assert.equal(formatMinutesAsHours(night.minutes), '8h 00m');
  assert.equal(getAutoStatusFromMinutes(night.minutes), 'Half Day');

  assert.equal(getAutoStatusFromMinutes(540), 'Present');
  assert.equal(getAutoStatusFromMinutes(240), 'Half Day');
  assert.equal(getAutoStatusFromMinutes(239), 'Absent');
});

test('getRoleDefaults and generateEmployeeIdFromMobile handle collisions cleanly', () => {
  assert.deepEqual(getRoleDefaults('Picker / Packer'), { department: 'Picking', shift: 'Day' });
  assert.deepEqual(getRoleDefaults('Store Manager'), { department: 'Management', shift: 'General' });

  assert.equal(generateEmployeeIdFromMobile('9876543210', []), 'TMK6-3210');
  assert.equal(
    generateEmployeeIdFromMobile('9123453210', ['TMK6-3210']),
    'TMK6-453210',
  );
  assert.equal(
    generateEmployeeIdFromMobile('9876543210', ['TMK6-3210', 'TMK6-543210']),
    'TMK6-9876543210',
  );
  assert.equal(generateEmployeeIdFromMobile('', ['TMK6-001']), 'TMK6-002');
});

test('buildEmployeeUpsertFromProfile creates new row, deduplicates by mobile, and updates role defaults', () => {
  const rahul = buildStaffProfile({
    mobile: '9876543210',
    name: 'Rahul Sharma',
    role: 'Picker / Packer',
  });

  const createPlan = buildEmployeeUpsertFromProfile(rahul, []);
  assert.equal(createPlan.mode, 'create');
  assert.equal(createPlan.employeeId, 'TMK6-3210');
  assert.equal(createPlan.input.department, 'Picking');
  assert.equal(createPlan.input.shift, 'Day');

  const existing: Employee[] = [
    {
      ...createPlan.input,
      createdBy: 'test',
      updatedBy: 'test',
      createdAt: null,
      updatedAt: null,
    },
  ];

  // Unchanged profile returns noop
  assert.equal(buildEmployeeUpsertFromProfile(rahul, existing).mode, 'noop');

  // Role change updates role and default department/shift
  const promoted = buildStaffProfile({
    mobile: '9876543210',
    name: 'Rahul Sharma',
    role: 'Store Manager',
  });
  const updatePlan = buildEmployeeUpsertFromProfile(promoted, existing);
  assert.equal(updatePlan.mode, 'update');
  assert.equal(updatePlan.employeeId, 'TMK6-3210');
  assert.equal(updatePlan.input.role, 'Store Manager');
  assert.equal(updatePlan.input.department, 'Management');
  assert.equal(updatePlan.input.shift, 'General');

  // Quick-add row gets a clean generated ID and defaults
  const quick = buildQuickSheetEmployeeInput(
    { mobile: '9123456789', name: 'Priya Patel', role: 'Shift Incharge' },
    existing,
  );
  assert.equal(quick.employeeId, 'TMK6-6789');
  assert.equal(quick.department, 'Operations');
  assert.equal(quick.shift, 'Day');
});

