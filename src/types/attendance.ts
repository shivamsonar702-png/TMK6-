import { Timestamp } from 'firebase/firestore';

export type AttendanceStatus = 'Present' | 'Absent' | 'Week Off' | 'Half Day';

export type NavTab = 'dashboard' | 'attendance' | 'employees' | 'reports';

export const ATTENDANCE_STATUSES: AttendanceStatus[] = [
  'Present',
  'Absent',
  'Week Off',
  'Half Day',
];

export const STAFF_ROLES = [
  'Picker / Packer',
  'Shift Incharge',
  'Sr. Shift Incharge',
  'Store Manager',
] as const;

export type StaffRole = (typeof STAFF_ROLES)[number];

export const DEFAULT_STAFF_ROLE: StaffRole = 'Picker / Packer';

export const STAFF_ROLE_META: Record<
  StaffRole,
  { shortLabel: string; description: string }
> = {
  'Picker / Packer': {
    shortLabel: 'Picker / Packer',
    description: 'Picking & packing',
  },
  'Shift Incharge': {
    shortLabel: 'Shift Incharge',
    description: 'Daily shift attendance',
  },
  'Sr. Shift Incharge': {
    shortLabel: 'Sr. Shift Incharge',
    description: 'Multi-shift oversight',
  },
  'Store Manager': {
    shortLabel: 'Store Manager',
    description: 'Full store access',
  },
};

export const SHIFT_PRESETS = ['Morning', 'Day', 'Afternoon', 'Night', 'General'] as const;

export const DEPARTMENT_PRESETS = [
  'Inbound',
  'Outbound',
  'Sorting',
  'Packing',
  'Picking',
  'Quality Check',
  'Loading',
] as const;

// Constraints synchronized verbatim with firebase-blueprint.json & firestore.rules
export const FIELD_LIMITS = {
  employeeIdMin: 1,
  employeeIdMax: 32,
  employeeIdPattern: /^[A-Za-z0-9_-]+$/,
  nameMin: 1,
  nameMax: 100,
  departmentMin: 1,
  departmentMax: 80,
  shiftMin: 1,
  shiftMax: 50,
  datePattern: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  monthPattern: /^[0-9]{4}-[0-9]{2}$/,
  timePattern: /^$|^([01][0-9]|2[0-3]):[0-5][0-9]$/,
  mobilePattern: /^[0-9]{10}$/,
  optionalMobilePattern: /^$|^[0-9]{10}$/,
  adminLabelMax: 80,
  uidPattern: /^[a-zA-Z0-9_-]+$/,
  uidMax: 128,
} as const;

export const PRIMARY_ADMIN_EMAIL = 'shivamsonar.702@gmail.com';

export interface StaffProfile {
  mobile: string;
  name: string;
  role: StaffRole;
  lastLoginAt: string;
}

export interface AdminUserRecord {
  uid: string;
  label: string;
  createdBy: string;
  createdAt: Timestamp | null;
}

export interface Employee {
  employeeId: string;
  name: string;
  role?: StaffRole;
  phone?: string;
  department: string;
  shift: string;
  createdBy: string;
  updatedBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface EmployeeFormInput {
  employeeId: string;
  name: string;
  role: StaffRole;
  phone: string;
  department: string;
  shift: string;
}

export interface AttendanceRecord {
  id: string;
  employeeDocId: string;
  employeeId: string;
  employeeName: string;
  role?: StaffRole;
  department: string;
  shift: string;
  date: string;
  month: string;
  status: AttendanceStatus;
  inTime: string;
  outTime: string;
  totalMinutes: number;
  updatedBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface DailyCounts {
  totalEmployees: number;
  present: number;
  absent: number;
  weekOff: number;
  halfDay: number;
  notMarked: number;
}
