/** Day of week where 0 = Sunday, 1 = Monday, ..., 6 = Saturday. */
export type DayOfWeek = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** ISO date string in YYYY-MM-DD format. */
export type ISODate = string;

/** Year-month string in YYYY-MM format. */
export type YearMonth = string;

export interface Pod {
  id: string;
  name: string;
  description?: string;
  leadEmployeeId?: string;
}

export interface Employee {
  id: string;
  name: string;
  podId: string;
  /** Maximum consecutive working days allowed (defaults to config.defaultMaxConsecutiveWorkingDays, typically 6). */
  maxConsecutiveWorkingDays?: number;
  /** Weekly offs required per full 7-day week (defaults to config.defaultWeeklyOffsPerWeek, typically 1). */
  weeklyOffsPerWeek?: number;
  /** Preferred days of the week for weekly offs (0 = Sun .. 6 = Sat). */
  preferredWeeklyOffDays?: DayOfWeek[];
}

export interface Brand {
  id: string;
  name: string;
  podId: string;
}

export type OperatingScheduleMode =
  | '365'
  | 'ALL_365'
  | 'ALL_EXCEPT_HOLIDAYS'
  | 'MON_SAT'
  | 'weekdays'
  | 'custom';

export interface OperatingCalendar {
  mode: OperatingScheduleMode;
  /** Days of the week the process operates (0 = Sun .. 6 = Sat). */
  operatingDays: DayOfWeek[];
  /** Whether the process operates on public holidays (true for 365 processes). */
  operatesOnPublicHolidays: boolean;
}

export interface Process {
  id: string;
  brandId: string;
  name: string;
  operatingCalendar: OperatingCalendar;
  /** Number of employees required on each operating day. */
  requiredHeadcount: number;
}

export interface Assignment {
  id: string;
  employeeId: string;
  processId: string;
  isPrimary?: boolean;
  allocationPercent?: number;
  startDate?: ISODate;
  endDate?: ISODate;
}

export interface PublicHoliday {
  id: string;
  date: ISODate;
  name: string;
  /** If omitted, applies to all pods. */
  podId?: string;
}

export type AbsenceType = 'leave' | 'sick' | 'training' | 'comp_off' | 'other';

export interface Absence {
  id: string;
  employeeId: string;
  startDate: ISODate;
  endDate: ISODate;
  type: AbsenceType;
  reason?: string;
}

export type RosterEntryStatus = 'WORK' | 'WO' | 'LEAVE' | 'PH' | 'COMP_OFF' | 'IDLE';

export interface RosterEntry {
  date: ISODate;
  employeeId: string;
  status: RosterEntryStatus;
  /** Present when status === 'WORK'. */
  processId?: string;
  /** True when the entry was provided as a locked constraint. */
  locked?: boolean;
  /** Present when status === 'LEAVE'. */
  absenceId?: string;
  /** Present when status === 'PH' or working on a public holiday. */
  holidayId?: string;
}

export interface Roster {
  month: YearMonth;
  entries: RosterEntry[];
}

export type ClosedReason = 'NON_OPERATING_DAY' | 'PUBLIC_HOLIDAY';

export interface DemandSlot {
  date: ISODate;
  dayOfWeek: DayOfWeek;
  processId: string;
  brandId: string;
  podId: string;
  isOperating: boolean;
  isPublicHoliday: boolean;
  holidayId?: string;
  closedReason?: ClosedReason;
  requiredHeadcount: number;
}

export interface ProcessDemandSummary {
  processId: string;
  brandId: string;
  operatingDays: number;
  publicHolidayOperatingDays: number;
  totalRequiredPersonDays: number;
}

export interface DemandResult {
  month: YearMonth;
  dates: ISODate[];
  slots: DemandSlot[];
  summaryByProcess: Record<string, ProcessDemandSummary>;
  totalRequiredPersonDays: number;
}

export type IssueSeverity = 'error' | 'warning' | 'info';

export type IssueCode =
  | 'UNCOVERED_DEMAND'
  | 'OVERSTAFFED_DEMAND'
  | 'OVER_ALLOCATED'
  | 'PREFERENCE_VIOLATED'
  | 'CONSECUTIVE_DAYS_EXCEEDED'
  | 'INSUFFICIENT_WEEKLY_OFFS'
  | 'ABSENCE_CONFLICT'
  | 'PROCESS_CLOSED_WORK'
  | 'UNASSIGNED_PROCESS_WORK'
  | 'DOUBLE_BOOKED_EMPLOYEE'
  | 'PUBLIC_HOLIDAY_WORKED'
  | 'LOCKED_ENTRY_CONFLICT';

export type ReplacementTier =
  | 'SAME_BRAND_OTHER_PROCESS'
  | 'SAME_POD_BACKUP'
  | 'SWAPPABLE_WEEKLY_OFF'
  | 'UNDER_CONSECUTIVE_LIMIT';

export interface ReplacementCandidate {
  employeeId: string;
  employeeName: string;
  podId: string;
  rank: number;
  tier: ReplacementTier;
  tierPriority: 1 | 2 | 3 | 4;
  currentStatus: RosterEntryStatus | 'UNSCHEDULED';
  projectedConsecutiveDays: number;
  maxConsecutiveWorkingDays: number;
  swapDate?: ISODate;
  reason: string;
}

export interface SuggestedFix {
  action: string;
  description: string;
  targetEmployeeId?: string;
  targetProcessId?: string;
  targetDate?: ISODate;
}

export interface ValidationIssue {
  id: string;
  severity: IssueSeverity;
  code: IssueCode;
  explanation: string;
  suggestedFixes: SuggestedFix[];
  date?: ISODate;
  weekStartDate?: ISODate;
  employeeId?: string;
  processId?: string;
  brandId?: string;
}

export interface ValidationResult {
  isValid: boolean;
  issues: ValidationIssue[];
  errorCount: number;
  warningCount: number;
  infoCount: number;
}

export interface GenerateRosterResult {
  roster: Roster;
  demand: DemandResult;
  validation: ValidationResult;
  issues: ValidationIssue[];
  isValid: boolean;
}

export interface SchedulingConfig {
  /** Default max consecutive working days if not specified on Employee. Default: 6. */
  defaultMaxConsecutiveWorkingDays?: number;
  /** Default weekly offs per full week if not specified on Employee. Default: 1. */
  defaultWeeklyOffsPerWeek?: number;
  /** Whether working on a public holiday emits an info issue. Default: true. */
  reportPublicHolidayWork?: boolean;
}

export interface SchedulingWorld {
  pods: Pod[];
  employees: Employee[];
  brands: Brand[];
  processes: Process[];
  assignments: Assignment[];
  publicHolidays: PublicHoliday[];
  absences: Absence[];
  config?: SchedulingConfig;
}
