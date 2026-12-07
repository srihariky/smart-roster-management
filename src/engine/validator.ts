import { getDayOfWeek, groupDatesIntoWeeks, isDateInRange } from './dateUtils';
import { computeDemand, findHolidayForPod } from './demand';
import type {
  Assignment,
  DemandSlot,
  Employee,
  Process,
  Roster,
  RosterEntry,
  SchedulingWorld,
  ValidationIssue,
  ValidationResult,
} from './types';

export const DEFAULT_MAX_CONSECUTIVE_DAYS = 6;
export const DEFAULT_WEEKLY_OFFS_PER_WEEK = 1;

function hasActiveAssignment(
  assignments: Assignment[],
  employeeId: string,
  processId: string,
  date: string,
): boolean {
  return assignments.some(
    (a) =>
      a.employeeId === employeeId &&
      a.processId === processId &&
      isDateInRange(date, a.startDate, a.endDate),
  );
}

/**
 * Validates a roster against process operating calendars, demand, assignments,
 * absences, public holidays, weekly-off rules, and consecutive working day limits.
 */
export function validate(roster: Roster, world: SchedulingWorld): ValidationResult {
  const issues: ValidationIssue[] = [];
  let issueSeq = 1;
  const nextId = (code: string) => `${code}-${issueSeq++}`;

  const defaultMaxConsec =
    world.config?.defaultMaxConsecutiveWorkingDays ?? DEFAULT_MAX_CONSECUTIVE_DAYS;
  const defaultWeeklyOffs =
    world.config?.defaultWeeklyOffsPerWeek ?? DEFAULT_WEEKLY_OFFS_PER_WEEK;
  const reportPublicHolidayWork = world.config?.reportPublicHolidayWork ?? true;

  const demand = computeDemand(roster.month, world);
  const dates = demand.dates;

  const employeeById = new Map<string, Employee>(world.employees.map((e) => [e.id, e]));
  const processById = new Map<string, Process>(world.processes.map((p) => [p.id, p]));
  const slotByKey = new Map<string, DemandSlot>(
    demand.slots.map((s) => [`${s.date}::${s.processId}`, s]),
  );

  // Index entries by employeeId -> date -> entries[]
  const entriesByEmpDate = new Map<string, Map<string, RosterEntry[]>>();
  // Count WORK entries by (date, processId)
  const workCountBySlot = new Map<string, RosterEntry[]>();

  for (const entry of roster.entries) {
    let empMap = entriesByEmpDate.get(entry.employeeId);
    if (!empMap) {
      empMap = new Map();
      entriesByEmpDate.set(entry.employeeId, empMap);
    }
    const list = empMap.get(entry.date) ?? [];
    list.push(entry);
    empMap.set(entry.date, list);

    if (entry.status === 'WORK' && entry.processId) {
      const slotKey = `${entry.date}::${entry.processId}`;
      const workList = workCountBySlot.get(slotKey) ?? [];
      workList.push(entry);
      workCountBySlot.set(slotKey, workList);
    }
  }

  // 1. Per-employee, per-date checks: double booking, absence conflict, closed process, unassigned process, PH worked
  for (const [employeeId, dateMap] of entriesByEmpDate.entries()) {
    const employee = employeeById.get(employeeId);

    for (const [date, entries] of dateMap.entries()) {
      if (entries.length > 1) {
        issues.push({
          id: nextId('DOUBLE_BOOKED_EMPLOYEE'),
          severity: 'error',
          code: 'DOUBLE_BOOKED_EMPLOYEE',
          date,
          employeeId,
          explanation: `Employee ${employee?.name ?? employeeId} has ${entries.length} roster entries on ${date}.`,
          suggestedFixes: [
            {
              action: 'DEDUPLICATE_ENTRY',
              description: `Keep a single roster entry for ${employee?.name ?? employeeId} on ${date}.`,
              targetEmployeeId: employeeId,
              targetDate: date,
            },
          ],
        });

        const workEntries = entries.filter((e) => e.status === 'WORK');
        if (workEntries.length > 1) {
          issues.push({
            id: nextId('OVER_ALLOCATED'),
            severity: 'error',
            code: 'OVER_ALLOCATED',
            date,
            employeeId,
            explanation: `Employee ${employee?.name ?? employeeId} is over-allocated with ${workEntries.length} concurrent WORK shifts on ${date}.`,
            suggestedFixes: [
              {
                action: 'REMOVE_EXTRA_SHIFT',
                description: `Keep only one WORK assignment for ${employee?.name ?? employeeId} on ${date} and reassign the other.`,
                targetEmployeeId: employeeId,
                targetDate: date,
              },
            ],
          });
        }
      }

      const entry = entries[0];
      if (entry.status !== 'WORK') continue;

      // Absence conflict
      const absence = world.absences.find(
        (a) => a.employeeId === employeeId && isDateInRange(date, a.startDate, a.endDate),
      );
      if (absence) {
        issues.push({
          id: nextId('ABSENCE_CONFLICT'),
          severity: 'error',
          code: 'ABSENCE_CONFLICT',
          date,
          employeeId,
          processId: entry.processId,
          explanation: `Employee ${employee?.name ?? employeeId} is scheduled to WORK on ${date} despite an active ${absence.type} absence (${absence.startDate} to ${absence.endDate}).`,
          suggestedFixes: [
            {
              action: 'MARK_LEAVE',
              description: `Change ${employee?.name ?? employeeId} on ${date} to LEAVE and reassign shift coverage.`,
              targetEmployeeId: employeeId,
              targetProcessId: entry.processId,
              targetDate: date,
            },
          ],
        });
      }

      if (!entry.processId) continue;

      const process = processById.get(entry.processId);
      // Unassigned process check
      if (!hasActiveAssignment(world.assignments, employeeId, entry.processId, date)) {
        issues.push({
          id: nextId('UNASSIGNED_PROCESS_WORK'),
          severity: 'error',
          code: 'UNASSIGNED_PROCESS_WORK',
          date,
          employeeId,
          processId: entry.processId,
          brandId: process?.brandId,
          explanation: `Employee ${employee?.name ?? employeeId} is scheduled to WORK on process ${process?.name ?? entry.processId} on ${date} without an active assignment.`,
          suggestedFixes: [
            {
              action: 'ADD_ASSIGNMENT',
              description: `Assign ${employee?.name ?? employeeId} to process ${process?.name ?? entry.processId} or reassign to an assigned employee.`,
              targetEmployeeId: employeeId,
              targetProcessId: entry.processId,
              targetDate: date,
            },
          ],
        });
      }

      // Process closed check
      const slot = slotByKey.get(`${date}::${entry.processId}`);
      if (slot && !slot.isOperating) {
        issues.push({
          id: nextId('PROCESS_CLOSED_WORK'),
          severity: 'error',
          code: 'PROCESS_CLOSED_WORK',
          date,
          employeeId,
          processId: entry.processId,
          brandId: slot.brandId,
          explanation: `Employee ${employee?.name ?? employeeId} is scheduled to WORK on ${process?.name ?? entry.processId} on ${date}, but the process is closed (${slot.closedReason}).`,
          suggestedFixes: [
            {
              action: slot.closedReason === 'PUBLIC_HOLIDAY' ? 'MARK_PH' : 'MARK_WO_OR_IDLE',
              description: `Mark ${employee?.name ?? employeeId} as ${slot.closedReason === 'PUBLIC_HOLIDAY' ? 'PH' : 'IDLE/WO'} on ${date}.`,
              targetEmployeeId: employeeId,
              targetProcessId: entry.processId,
              targetDate: date,
            },
          ],
        });
      } else if (slot && slot.isOperating && slot.isPublicHoliday && reportPublicHolidayWork) {
        const holiday = findHolidayForPod(date, slot.podId, world.publicHolidays);
        issues.push({
          id: nextId('PUBLIC_HOLIDAY_WORKED'),
          severity: 'info',
          code: 'PUBLIC_HOLIDAY_WORKED',
          date,
          employeeId,
          processId: entry.processId,
          brandId: slot.brandId,
          explanation: `Employee ${employee?.name ?? employeeId} is scheduled to WORK on ${process?.name ?? entry.processId} on public holiday "${holiday?.name ?? date}" (${date}) because the process operates on holidays.`,
          suggestedFixes: [
            {
              action: 'GRANT_COMP_OFF',
              description: `Record compensatory off eligibility for ${employee?.name ?? employeeId} for working on ${date}.`,
              targetEmployeeId: employeeId,
              targetProcessId: entry.processId,
              targetDate: date,
            },
          ],
        });
      }
    }
  }

  // 2. Demand coverage checks (UNCOVERED_DEMAND & OVERSTAFFED_DEMAND)
  for (const slot of demand.slots) {
    if (!slot.isOperating && slot.requiredHeadcount === 0) continue;
    const key = `${slot.date}::${slot.processId}`;
    const assigned = workCountBySlot.get(key) ?? [];
    const process = processById.get(slot.processId);

    if (assigned.length < slot.requiredHeadcount) {
      const gap = slot.requiredHeadcount - assigned.length;
      issues.push({
        id: nextId('UNCOVERED_DEMAND'),
        severity: 'error',
        code: 'UNCOVERED_DEMAND',
        date: slot.date,
        processId: slot.processId,
        brandId: slot.brandId,
        explanation: `Process "${process?.name ?? slot.processId}" requires ${slot.requiredHeadcount} employee(s) on ${slot.date}${slot.isPublicHoliday ? ' (public holiday)' : ''}, but only ${assigned.length} assigned (gap of ${gap}).`,
        suggestedFixes: [
          {
            action: 'ASSIGN_BACKUP_RESOURCE',
            description: `Cross-train or assign ${gap} additional/float employee(s) to "${process?.name ?? slot.processId}" on ${slot.date}.`,
            targetProcessId: slot.processId,
            targetDate: slot.date,
          },
          {
            action: 'SWAP_WEEKLY_OFF',
            description: `Move an assigned employee's weekly off away from ${slot.date} if another employee can cover the alternate day.`,
            targetProcessId: slot.processId,
            targetDate: slot.date,
          },
        ],
      });
    } else if (assigned.length > slot.requiredHeadcount) {
      issues.push({
        id: nextId('OVERSTAFFED_DEMAND'),
        severity: 'warning',
        code: 'OVERSTAFFED_DEMAND',
        date: slot.date,
        processId: slot.processId,
        brandId: slot.brandId,
        explanation: `Process "${process?.name ?? slot.processId}" requires ${slot.requiredHeadcount} employee(s) on ${slot.date}, but ${assigned.length} are scheduled.`,
        suggestedFixes: [
          {
            action: 'REALLOCATE_OR_GRANT_OFF',
            description: `Reassign excess employee(s) on ${slot.date} to another process or grant a weekly off.`,
            targetProcessId: slot.processId,
            targetDate: slot.date,
          },
        ],
      });
    }
  }

  // 3. Consecutive working days & weekly off checks per employee
  const weeks = groupDatesIntoWeeks(dates);

  for (const employee of world.employees) {
    const empMap = entriesByEmpDate.get(employee.id);
    if (!empMap) continue;

    const maxConsec = employee.maxConsecutiveWorkingDays ?? defaultMaxConsec;
    const weeklyOffsReq = employee.weeklyOffsPerWeek ?? defaultWeeklyOffs;

    // Consecutive working days scan
    let streakStart: string | null = null;
    let streakLen = 0;

    const flushStreak = (endDate: string) => {
      if (streakLen > maxConsec && streakStart) {
        issues.push({
          id: nextId('CONSECUTIVE_DAYS_EXCEEDED'),
          severity: 'error',
          code: 'CONSECUTIVE_DAYS_EXCEEDED',
          date: endDate,
          employeeId: employee.id,
          explanation: `Employee ${employee.name} is scheduled for ${streakLen} consecutive working days (${streakStart} to ${endDate}), exceeding the limit of ${maxConsec}.`,
          suggestedFixes: [
            {
              action: 'INSERT_WEEKLY_OFF',
              description: `Insert a weekly off (WO) for ${employee.name} within ${streakStart}..${endDate} and cover the shift with another resource.`,
              targetEmployeeId: employee.id,
              targetDate: endDate,
            },
          ],
        });
      }
      streakStart = null;
      streakLen = 0;
    };

    let prevDate: string | null = null;
    for (const date of dates) {
      const entry = empMap.get(date)?.[0];
      if (entry?.status === 'WORK') {
        if (streakLen === 0) streakStart = date;
        streakLen += 1;
      } else if (streakLen > 0 && prevDate) {
        flushStreak(prevDate);
      }
      prevDate = date;
    }
    if (streakLen > 0 && prevDate) {
      flushStreak(prevDate);
    }

    // Weekly off check per calendar week
    const maxWorkInWeek = Math.max(0, 7 - weeklyOffsReq);
    for (const week of weeks) {
      let workDays = 0;
      for (const d of week) {
        if (empMap.get(d)?.[0]?.status === 'WORK') {
          workDays += 1;
        }
      }
      if (workDays > maxWorkInWeek) {
        const weekStart = week[0];
        issues.push({
          id: nextId('INSUFFICIENT_WEEKLY_OFFS'),
          severity: 'error',
          code: 'INSUFFICIENT_WEEKLY_OFFS',
          weekStartDate: weekStart,
          employeeId: employee.id,
          explanation: `Employee ${employee.name} works ${workDays} days in the week starting ${weekStart}, leaving fewer than ${weeklyOffsReq} weekly off(s).`,
          suggestedFixes: [
            {
              action: 'ASSIGN_WEEKLY_OFF',
              description: `Schedule at least ${weeklyOffsReq} weekly off(s) for ${employee.name} in the week starting ${weekStart}.`,
              targetEmployeeId: employee.id,
              targetDate: weekStart,
            },
          ],
        });
      }

      // Weekly-off preference check on full 7-day weeks
      const preferredDays = employee.preferredWeeklyOffDays;
      if (preferredDays && preferredDays.length > 0 && week.length === 7) {
        const woDates = week.filter((d) => empMap.get(d)?.[0]?.status === 'WO');
        const hasPreferredDayAvailable = week.some(
          (d) => preferredDays.includes(getDayOfWeek(d)) && empMap.get(d)?.[0]?.status !== 'LEAVE',
        );
        const hasPreferredWo = woDates.some((d) => preferredDays.includes(getDayOfWeek(d)));
        if (woDates.length > 0 && hasPreferredDayAvailable && !hasPreferredWo) {
          const weekStart = week[0];
          issues.push({
            id: nextId('PREFERENCE_VIOLATED'),
            severity: 'warning',
            code: 'PREFERENCE_VIOLATED',
            weekStartDate: weekStart,
            date: woDates[0],
            employeeId: employee.id,
            explanation: `Employee ${employee.name} has weekly off on ${woDates.join(', ')} instead of their preferred day(s) in the week starting ${weekStart}.`,
            suggestedFixes: [
              {
                action: 'SWAP_WEEKLY_OFF_TO_PREFERRED',
                description: `Swap ${employee.name}'s weekly off in week ${weekStart} to a preferred day if coverage allows.`,
                targetEmployeeId: employee.id,
                targetDate: woDates[0],
              },
            ],
          });
        }
      }
    }
  }

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;
  const infoCount = issues.filter((i) => i.severity === 'info').length;

  return {
    isValid: errorCount === 0,
    issues,
    errorCount,
    warningCount,
    infoCount,
  };
}
