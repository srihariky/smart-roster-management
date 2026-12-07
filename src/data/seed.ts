import type {
  Absence,
  Assignment,
  Brand,
  DayOfWeek,
  Employee,
  OperatingCalendar,
  Pod,
  Process,
  PublicHoliday,
  SchedulingWorld,
  YearMonth,
} from '../engine/types';

export const SEED_TARGET_MONTH: YearMonth = '2026-12';

const ALL_DAYS: DayOfWeek[] = [0, 1, 2, 3, 4, 5, 6];
const MON_SAT_DAYS: DayOfWeek[] = [1, 2, 3, 4, 5, 6];

const CAL_ALL_365: OperatingCalendar = {
  mode: 'ALL_365',
  operatingDays: ALL_DAYS,
  operatesOnPublicHolidays: true,
};

const CAL_ALL_EXCEPT_HOLIDAYS: OperatingCalendar = {
  mode: 'ALL_EXCEPT_HOLIDAYS',
  operatingDays: ALL_DAYS,
  operatesOnPublicHolidays: false,
};

const CAL_MON_SAT: OperatingCalendar = {
  mode: 'MON_SAT',
  operatingDays: MON_SAT_DAYS,
  operatesOnPublicHolidays: false,
};

export const INTENTIONAL_CONFLICT_BRAND_ID = 'brand-01';
export const RESOLVED_365_BRAND_ID = 'brand-02';

export function createSeedWorld(): SchedulingWorld {
  const pods: Pod[] = [
    { id: 'pod-1', name: 'North America Pod', leadEmployeeId: 'emp-02' },
    { id: 'pod-2', name: 'EMEA Pod', leadEmployeeId: 'emp-08' },
    { id: 'pod-3', name: 'APAC Pod', leadEmployeeId: 'emp-13' },
    { id: 'pod-4', name: 'Enterprise Pod', leadEmployeeId: 'emp-22a' },
  ];

  const brands: Brand[] = [];
  const processes: Process[] = [];
  const employees: Employee[] = [];
  const assignments: Assignment[] = [];

  // 19 single-employee brands (brand-01 .. brand-19)
  // brand-01: ALL_365 WITHOUT backup (intentional flagged conflict)
  // brand-02: ALL_365 WITH floater-1 backup (resolved conflict)
  // brand-03 .. brand-19: MON_SAT (closed Sundays & PHs)
  for (let i = 1; i <= 19; i++) {
    const num = String(i).padStart(2, '0');
    const brandId = `brand-${num}`;
    const podId = `pod-${((i - 1) % 4) + 1}`;
    const empId = `emp-${num}`;
    const procId = `proc-${num}`;

    const calendar =
      i === 1 || i === 2 ? CAL_ALL_365 : CAL_MON_SAT;

    brands.push({
      id: brandId,
      name:
        i === 1
          ? 'Brand 01 (365 No-Backup)'
          : i === 2
            ? 'Brand 02 (365 With-Backup)'
            : `Brand ${num}`,
      podId,
    });

    processes.push({
      id: procId,
      brandId,
      name: `Process ${num}`,
      operatingCalendar: calendar,
      requiredHeadcount: 1,
    });

    employees.push({
      id: empId,
      name: `Specialist ${num}`,
      podId,
    });

    assignments.push({
      id: `asg-${num}`,
      employeeId: empId,
      processId: procId,
      isPrimary: true,
    });
  }

  // 2 two-employee brands (brand-20, brand-21)
  brands.push({ id: 'brand-20', name: 'Brand 20 (Dual)', podId: 'pod-1' });
  processes.push({
    id: 'proc-20',
    brandId: 'brand-20',
    name: 'Process 20 Shared',
    operatingCalendar: CAL_ALL_EXCEPT_HOLIDAYS,
    requiredHeadcount: 1,
  });
  employees.push(
    { id: 'emp-20a', name: 'Specialist 20A', podId: 'pod-1' },
    { id: 'emp-20b', name: 'Specialist 20B', podId: 'pod-1' },
  );
  assignments.push(
    { id: 'asg-20a', employeeId: 'emp-20a', processId: 'proc-20', isPrimary: true },
    { id: 'asg-20b', employeeId: 'emp-20b', processId: 'proc-20', isPrimary: true },
  );

  brands.push({ id: 'brand-21', name: 'Brand 21 (Dual 365)', podId: 'pod-2' });
  processes.push({
    id: 'proc-21',
    brandId: 'brand-21',
    name: 'Process 21 365',
    operatingCalendar: CAL_ALL_365,
    requiredHeadcount: 1,
  });
  employees.push(
    { id: 'emp-21a', name: 'Specialist 21A', podId: 'pod-2' },
    { id: 'emp-21b', name: 'Specialist 21B', podId: 'pod-2' },
  );
  assignments.push(
    { id: 'asg-21a', employeeId: 'emp-21a', processId: 'proc-21', isPrimary: true },
    { id: 'asg-21b', employeeId: 'emp-21b', processId: 'proc-21', isPrimary: true },
  );

  // 3 three-employee brands (brand-22, brand-23, brand-24)
  brands.push({ id: 'brand-22', name: 'Brand 22 (Trio 365)', podId: 'pod-4' });
  processes.push({
    id: 'proc-22',
    brandId: 'brand-22',
    name: 'Process 22 365',
    operatingCalendar: CAL_ALL_365,
    requiredHeadcount: 1,
  });
  employees.push(
    { id: 'emp-22a', name: 'Specialist 22A', podId: 'pod-4' },
    { id: 'emp-22b', name: 'Specialist 22B', podId: 'pod-4' },
    { id: 'emp-22c', name: 'Specialist 22C', podId: 'pod-4' },
  );
  assignments.push(
    { id: 'asg-22a', employeeId: 'emp-22a', processId: 'proc-22', isPrimary: true },
    { id: 'asg-22b', employeeId: 'emp-22b', processId: 'proc-22', isPrimary: true },
    { id: 'asg-22c', employeeId: 'emp-22c', processId: 'proc-22', isPrimary: true },
  );

  // brand-23: 3 employees, 2 distinct processes
  brands.push({ id: 'brand-23', name: 'Brand 23 (Trio Multi-Proc)', podId: 'pod-3' });
  processes.push(
    {
      id: 'proc-23a',
      brandId: 'brand-23',
      name: 'Process 23A',
      operatingCalendar: CAL_ALL_EXCEPT_HOLIDAYS,
      requiredHeadcount: 1,
    },
    {
      id: 'proc-23b',
      brandId: 'brand-23',
      name: 'Process 23B',
      operatingCalendar: CAL_MON_SAT,
      requiredHeadcount: 1,
    },
  );
  employees.push(
    { id: 'emp-23a', name: 'Specialist 23A', podId: 'pod-3' },
    { id: 'emp-23b', name: 'Specialist 23B', podId: 'pod-3' },
    { id: 'emp-23c', name: 'Specialist 23C', podId: 'pod-3' },
  );
  assignments.push(
    { id: 'asg-23a-1', employeeId: 'emp-23a', processId: 'proc-23a', isPrimary: true },
    { id: 'asg-23b-1', employeeId: 'emp-23b', processId: 'proc-23a', isPrimary: true },
    { id: 'asg-23b-2', employeeId: 'emp-23b', processId: 'proc-23b', isPrimary: false },
    { id: 'asg-23c-2', employeeId: 'emp-23c', processId: 'proc-23b', isPrimary: true },
    { id: 'asg-23a-2', employeeId: 'emp-23a', processId: 'proc-23b', isPrimary: false },
  );

  // brand-24: 3 employees, Mon-Sat headcount 2
  brands.push({ id: 'brand-24', name: 'Brand 24 (Trio Mon-Sat)', podId: 'pod-4' });
  processes.push({
    id: 'proc-24',
    brandId: 'brand-24',
    name: 'Process 24',
    operatingCalendar: CAL_MON_SAT,
    requiredHeadcount: 2,
  });
  employees.push(
    { id: 'emp-24a', name: 'Specialist 24A', podId: 'pod-4' },
    { id: 'emp-24b', name: 'Specialist 24B', podId: 'pod-4' },
    { id: 'emp-24c', name: 'Specialist 24C', podId: 'pod-4' },
  );
  assignments.push(
    { id: 'asg-24a', employeeId: 'emp-24a', processId: 'proc-24', isPrimary: true },
    { id: 'asg-24b', employeeId: 'emp-24b', processId: 'proc-24', isPrimary: true },
    { id: 'asg-24c', employeeId: 'emp-24c', processId: 'proc-24', isPrimary: true },
  );

  // 2 floaters + 2 pod-level backup specialists = 36 employees total
  employees.push(
    { id: 'floater-1', name: 'Floater One', podId: 'pod-2' },
    { id: 'floater-2', name: 'Floater Two', podId: 'pod-1' },
    { id: 'emp-lead-3', name: 'Pod 3 Backup Lead', podId: 'pod-3' },
    { id: 'emp-lead-4', name: 'Pod 4 Backup Lead', podId: 'pod-4' },
  );

  // Floater 1 backs up brand-02 (resolved 365 single-resource brand) + brand-06
  assignments.push(
    { id: 'asg-fl1-02', employeeId: 'floater-1', processId: 'proc-02', isPrimary: false },
    { id: 'asg-fl1-06', employeeId: 'floater-1', processId: 'proc-06', isPrimary: false },
    { id: 'asg-fl2-05', employeeId: 'floater-2', processId: 'proc-05', isPrimary: false },
    { id: 'asg-fl2-09', employeeId: 'floater-2', processId: 'proc-09', isPrimary: false },
  );

  const publicHolidays: PublicHoliday[] = [
    { id: 'ph-xmas', date: '2026-12-25', name: 'Christmas Day' },
    { id: 'ph-boxing', date: '2026-12-26', name: 'Boxing Day', podId: 'pod-2' },
  ];

  const absences: Absence[] = [
    {
      id: 'abs-1',
      employeeId: 'emp-22c',
      startDate: '2026-12-10',
      endDate: '2026-12-16',
      type: 'leave',
      reason: 'Annual leave',
    },
    {
      id: 'abs-2',
      employeeId: 'emp-23c',
      startDate: '2026-12-18',
      endDate: '2026-12-22',
      type: 'leave',
      reason: 'Personal leave',
    },
    {
      id: 'abs-3',
      employeeId: 'emp-20b',
      startDate: '2026-12-03',
      endDate: '2026-12-05',
      type: 'training',
      reason: 'Product certification',
    },
  ];

  return {
    pods,
    brands,
    processes,
    employees,
    assignments,
    publicHolidays,
    absences,
  };
}

export const seedWorld: SchedulingWorld = createSeedWorld();
