import { Timestamp } from 'firebase/firestore';

export type UserRole = 'admin' | 'employee';

export type PortalAttendanceStatus = 'Present' | 'Absent' | 'Half Day' | 'Weekoff';

export type AccountStatus = 'active' | 'inactive';

export type LeaveStatus = 'Pending' | 'Approved' | 'Rejected';

export type QueryCategory =
  | 'Attendance'
  | 'Shift Timing'
  | 'Punch Issue'
  | 'Salary / Payroll'
  | 'Leave'
  | 'Other';

export type QueryStatus = 'Open' | 'In Progress' | 'Resolved';

export const QUERY_CATEGORIES: QueryCategory[] = [
  'Attendance',
  'Shift Timing',
  'Punch Issue',
  'Salary / Payroll',
  'Leave',
  'Other',
];

export type AdminNavTab =
  | 'dashboard'
  | 'employees'
  | 'attendance'
  | 'qr-desk'
  | 'shifts'
  | 'leaves'
  | 'queries'
  | 'daily-reports'
  | 'monthly-reports'
  | 'users'
  | 'audit-logs'
  | 'settings';

export type EmployeeNavTab =
  | 'overview'
  | 'calendar'
  | 'history'
  | 'leaves'
  | 'help'
  | 'profile'
  | 'settings';

export const PORTAL_STATUS_OPTIONS: PortalAttendanceStatus[] = ['Present', 'Half Day', 'Absent', 'Weekoff'];

export const DESIGNATION_OPTIONS = [
  'Sr. Shift Incharge',
  'Shift Incharge',
  'Picker / Packer',
  'Store Manager',
  'Quality Associate',
  'Sorter',
] as const;

export const PRIMARY_ADMIN_EMAIL = 'shivamsonar.702@gmail.com';
export const ADMIN_CONTACT_NUMBER = '8855018443';
export const ADMIN_CONTACT_DISPLAY = '+91 88550 18443';
export const ADMIN_CONTACT_NAME = 'Shivam Sonar (TMK6 Admin)';
export const WEEKOFF_SHIFT_ID = 'WEEKOFF';
export const PORTAL_NAME = 'Amazon Now – TMK6 Employee Management Portal';
export const FACILITY_CODE = 'TMK6';

// Synchronized verbatim with firebase-blueprint.json & firestore.rules
export const LIMITS = {
  idPattern: /^[a-zA-Z0-9_-]+$/,
  empIdPattern: /^[A-Za-z0-9_-]+$/,
  empIdMax: 32,
  nameMax: 100,
  emailMax: 160,
  mobilePattern: /^[0-9]{10}$/,
  optionalMobilePattern: /^$|^[0-9]{10}$/,
  designationMax: 80,
  shiftNameMax: 50,
  datePattern: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  monthPattern: /^[0-9]{4}-[0-9]{2}$/,
  timePattern: /^([01][0-9]|2[0-3]):[0-5][0-9]$/,
  leaveReasonMin: 3,
  leaveReasonMax: 500,
  querySubjectMin: 3,
  querySubjectMax: 120,
  queryMessageMin: 5,
  queryMessageMax: 800,
  queryReplyMax: 600,
  adminNoteMax: 400,
  summaryMax: 300,
  qrSecretPattern: /^[A-Za-z0-9]{16,64}$/,
} as const;

export interface UserAccount {
  uid: string;
  email: string;
  displayName: string;
  mobile: string;
  role: UserRole;
  adminId?: string;
  employeeId: string;
  active: boolean;
  createdBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ShiftDoc {
  shiftId: string;
  name: string;
  startTime: string;
  endTime: string;
  crossesMidnight: boolean;
  active: boolean;
  createdBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface EmployeeDoc {
  employeeId: string;
  name: string;
  mobile: string;
  email: string;
  designation: string;
  shiftId: string;
  shiftName: string;
  joiningDate: string;
  status: AccountStatus;
  authUid: string;
  createdBy: string;
  updatedBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface EmployeeFormData {
  employeeId: string;
  name: string;
  mobile: string;
  email: string;
  designation: string;
  shiftId: string;
  shiftName: string;
  joiningDate: string;
  status: AccountStatus;
}

export interface AttendanceDoc {
  id: string;
  employeeId: string;
  employeeUid: string;
  employeeName: string;
  designation: string;
  date: string;
  month: string;
  status: PortalAttendanceStatus;
  shiftId: string;
  shiftName: string;
  markedBy: string;
  markedByEmail: string;
  punchInTime?: string;
  punchOutTime?: string;
  workedMinutes?: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface LeaveRequestDoc {
  requestId: string;
  employeeId: string;
  employeeUid: string;
  employeeName: string;
  startDate: string;
  endDate: string;
  reason: string;
  status: LeaveStatus;
  adminNote: string;
  reviewedBy: string;
  reviewedAt: Timestamp | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ShiftScheduleDoc {
  scheduleId: string;
  employeeId: string;
  employeeUid: string;
  employeeName: string;
  date: string;
  shiftId: string;
  shiftName: string;
  startTime: string;
  endTime: string;
  assignedBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface EmployeeQueryDoc {
  queryId: string;
  employeeId: string;
  employeeUid: string;
  employeeName: string;
  employeeMobile: string;
  category: QueryCategory;
  subject: string;
  message: string;
  status: QueryStatus;
  adminReply: string;
  repliedBy: string;
  repliedAt: Timestamp | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface AuditLogDoc {
  logId: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  actorUid: string;
  actorEmail: string;
  createdAt: Timestamp | null;
}

export interface AdminSettingsDoc {
  portalName: string;
  facilityCode: string;
  defaultShiftId: string;
  companyAddress: string;
  weekoffPolicy: string;
  updatedBy: string;
  updatedAt: Timestamp | null;
}

export interface QrAttendanceConfigDoc {
  configId: string;
  facilityCode: string;
  secret: string;
  slotSeconds: number;
  active: boolean;
  updatedBy: string;
  updatedAt: Timestamp | null;
}

export interface AdminDashboardCounts {
  totalEmployees: number;
  activeEmployees: number;
  present: number;
  absent: number;
  weekoff: number;
  notMarked: number;
  monthlyAttendancePct: number;
}
