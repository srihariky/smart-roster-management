import { getDayOfWeek, groupDatesIntoWeeks, isDateInRange } from './dateUtils';
import { computeDemand, findHolidayForPod } from './demand';
import type {
  Assignment,
  DemandSlot,
  Employee,
  ISODate,
  Roster,
  RosterEntry,
  SchedulingWorld,
  YearMonth,
  GenerateRosterResult,
} from './types';
import {
  DEFAULT_MAX_CONSECUTIVE_DAYS,
  DEFAULT_WEEKLY_OFFS_PER_WEEK,
  validate,
} from './validator';

type Grid = Map<string, Map<ISODate, RosterEntry>>;

function getEmployeeAssignmentsOnDate(
  assignments: Assignment[],
  employeeId: string,
  date: ISODate,
): Assignment[] {
  return assignments.filter(
    (a) => a.employeeId === employeeId && isDateInRange(date, a.startDate, a.endDate),
  );
}

/**
 * Checks the maximum consecutive working-day streak around `targetDate` if `targetDate`
 * is treated as WORK, based on current grid entries.
 */
function streakLengthIfWorked(
  empMap: Map<ISODate, RosterEntry>,
  dates: ISODate[],
  targetIdx: number,
): number {
  let len = 1;
  for (let i = targetIdx - 1; i >= 0; i--) {
    const entry = empMap.get(dates[i]);
    if (entry?.status === 'WORK') len++;
    else break;
  }
  for (let i = targetIdx + 1; i < dates.length; i++) {
    const entry = empMap.get(dates[i]);
    if (entry?.status === 'WORK') len++;
    else break;
  }
  return len;
}

/**
 * Estimates the maximum consecutive potential-working streak (days not LEAVE/WO/PH)
 * around `targetDate` if `targetDate` is NOT a WO. Used during WO placement before shifts are assigned.
 */
function potentialStreakWithoutWO(
  empMap: Map<ISODate, RosterEntry>,
  dates: ISODate[],
  dateIdx: Map<ISODate, number>,
  candidateWoDate: ISODate,
): { maxStreak: number } {
  let maxStreak = 0;
  let current = 0;
  for (const d of dates) {
    if (d === candidateWoDate) {
      current = 0;
      continue;
    }
    const entry = empMap.get(d);
    if (
      entry &&
      (entry.status === 'WO' ||
        entry.status === 'LEAVE' ||
        entry.status === 'PH' ||
        entry.status === 'COMP_OFF' ||
        entry.status === 'IDLE')
    ) {
      current = 0;
    } else {
      current += 1;
      if (current > maxStreak) maxStreak = current;
    }
  }
  void dateIdx;
  return { maxStreak };
}

/**
 * Generates a monthly roster using:
 * 1. Locked entries & absence application
 * 2. Most-constrained-first weekly-off assignment
 * 3. Most-constrained-first shift assignment
 * 4. Repair pass for uncovered demand & consecutive-day limits
 * 5. Full validation (unresolved gaps are always returned as issues)
 */
export function generateRoster(
  month: YearMonth,
  lockedEntries: RosterEntry[],
  world: SchedulingWorld,
): GenerateRosterResult {
  const demand = computeDemand(month, world);
  const dates = demand.dates;
  const dateIdx = new Map<ISODate, number>(dates.map((d, i) => [d, i]));
  const weeks = groupDatesIntoWeeks(dates);

  const defaultMaxConsec =
    world.config?.defaultMaxConsecutiveWorkingDays ?? DEFAULT_MAX_CONSECUTIVE_DAYS;
  const defaultWeeklyOffs =
    world.config?.defaultWeeklyOffsPerWeek ?? DEFAULT_WEEKLY_OFFS_PER_WEEK;

  const slotByKey = new Map<string, DemandSlot>(
    demand.slots.map((s) => [`${s.date}::${s.processId}`, s]),
  );
  const slotsByDate = new Map<ISODate, DemandSlot[]>();
  for (const s of demand.slots) {
    const list = slotsByDate.get(s.date) ?? [];
    list.push(s);
    slotsByDate.set(s.date, list);
  }

  const grid: Grid = new Map();
  for (const emp of world.employees) {
    grid.set(emp.id, new Map());
  }

  // 1. Apply locked entries for this month
  for (const locked of lockedEntries) {
    if (!dateIdx.has(locked.date)) continue;
    const empMap = grid.get(locked.employeeId);
    if (!empMap) continue;
    empMap.set(locked.date, { ...locked, locked: true });
  }

  // 2. Apply absences and closed-process public holidays on unlocked dates
  for (const emp of world.employees) {
    const empMap = grid.get(emp.id)!;
    for (const date of dates) {
      if (empMap.has(date)) continue;
      const absence = world.absences.find(
        (a) => a.employeeId === emp.id && isDateInRange(date, a.startDate, a.endDate),
      );
      if (absence) {
        empMap.set(date, {
          date,
          employeeId: emp.id,
          status: 'LEAVE',
          absenceId: absence.id,
        });
        continue;
      }

      const holiday = findHolidayForPod(date, emp.podId, world.publicHolidays);
      if (holiday) {
        const empAssignments = getEmployeeAssignmentsOnDate(world.assignments, emp.id, date);
        const anyAssignedProcessOpen = empAssignments.some((a) => {
          const s = slotByKey.get(`${date}::${a.processId}`);
          return Boolean(s?.isOperating);
        });
        if (!anyAssignedProcessOpen) {
          empMap.set(date, {
            date,
            employeeId: emp.id,
            status: 'PH',
            holidayId: holiday.id,
          });
        }
      }
    }
  }

  // Helper: count how many employees can potentially work (date, processId)
  const countPotentialAvailable = (date: ISODate, processId: string, excludeEmpId?: string): number => {
    let count = 0;
    for (const emp of world.employees) {
      if (emp.id === excludeEmpId) continue;
      const active = getEmployeeAssignmentsOnDate(world.assignments, emp.id, date).some(
        (a) => a.processId === processId,
      );
      if (!active) continue;
      const existing = grid.get(emp.id)!.get(date);
      if (!existing) {
        count += 1;
      } else if (existing.status === 'WORK' && existing.processId === processId) {
        count += 1;
      }
    }
    return count;
  };

  // Helper: minimum coverage slack if `emp` takes a WO on `date`
  const minSlackIfOff = (emp: Employee, date: ISODate): number => {
    const activeAssignments = getEmployeeAssignmentsOnDate(world.assignments, emp.id, date);
    let minSlack = Infinity;
    for (const a of activeAssignments) {
      const slot = slotByKey.get(`${date}::${a.processId}`);
      if (!slot || !slot.isOperating || slot.requiredHeadcount === 0) continue;
      const availableWithoutEmp = countPotentialAvailable(date, a.processId, emp.id);
      const slack = availableWithoutEmp - slot.requiredHeadcount;
      if (slack < minSlack) minSlack = slack;
    }
    return minSlack;
  };

  // 3. Most-constrained-first weekly-off assignment (week by week)
  for (const week of weeks) {
    // Track how many non-working days each employee needs in this week
    const neededOffs = new Map<string, number>();

    for (const emp of world.employees) {
      const empMap = grid.get(emp.id)!;
      const weeklyOffsReq = emp.weeklyOffsPerWeek ?? defaultWeeklyOffs;
      const maxWorkInWeek = Math.max(0, 7 - weeklyOffsReq);
      const targetMinOffs = Math.max(0, week.length - maxWorkInWeek);

      let existingOffs = 0;
      for (const d of week) {
        const entry = empMap.get(d);
        if (entry && entry.status !== 'WORK') {
          existingOffs += 1;
        }
      }
      neededOffs.set(emp.id, Math.max(0, targetMinOffs - existingOffs));
    }

    // Repeatedly pick the most-constrained employee who still needs a WO in this week
    while (true) {
      const pending = world.employees.filter((e) => (neededOffs.get(e.id) ?? 0) > 0);
      if (pending.length === 0) break;

      type CandidateEval = {
        emp: Employee;
        candidates: ISODate[];
        feasibleCount: number;
      };

      const evals: CandidateEval[] = pending.map((emp) => {
        const empMap = grid.get(emp.id)!;
        const candidates = week.filter((d) => !empMap.has(d));
        const feasibleCount = candidates.filter((d) => minSlackIfOff(emp, d) >= 0).length;
        return { emp, candidates, feasibleCount };
      });

      // Most-constrained-first: fewest feasible days, then fewest total candidate days
      evals.sort((a, b) => {
        if (a.feasibleCount !== b.feasibleCount) return a.feasibleCount - b.feasibleCount;
        if (a.candidates.length !== b.candidates.length) return a.candidates.length - b.candidates.length;
        return a.emp.id.localeCompare(b.emp.id);
      });

      const chosen = evals[0];
      if (chosen.candidates.length === 0) {
        // No unlocked days left in this week for this employee
        neededOffs.set(chosen.emp.id, 0);
        continue;
      }

      const emp = chosen.emp;
      const empMap = grid.get(emp.id)!;
      const maxConsec = emp.maxConsecutiveWorkingDays ?? defaultMaxConsec;

      // Score candidate days for WO
      let bestDay = chosen.candidates[0];
      let bestScore = -Infinity;

      for (const d of chosen.candidates) {
        const slack = minSlackIfOff(emp, d);
        const isClosedForAll = slack === Infinity;
        const coverageFeasible = slack >= 0 ? 1 : 0;
        const { maxStreak } = potentialStreakWithoutWO(empMap, dates, dateIdx, d);
        const streakOk = maxStreak <= maxConsec ? 1 : 0;
        const prefBonus = emp.preferredWeeklyOffDays?.includes(getDayOfWeek(d)) ? 500 : 0;

        // Higher score is better:
        // 1) Coverage feasible (doesn't create a gap)
        // 2) Keeps consecutive working streak <= maxConsec
        // 3) Closed-for-all processes (e.g. weekend on 5-day process) or highest positive slack
        // 4) Preferred weekly-off day
        // 5) Lower maxStreak (breaks long streaks near the middle)
        const slackScore = isClosedForAll ? 1000 : Math.min(slack, 500);
        const score =
          coverageFeasible * 1_000_000 +
          streakOk * 100_000 +
          slackScore * 100 +
          prefBonus -
          maxStreak * 10;

        if (score > bestScore) {
          bestScore = score;
          bestDay = d;
        }
      }

      empMap.set(bestDay, {
        date: bestDay,
        employeeId: emp.id,
        status: 'WO',
      });
      neededOffs.set(emp.id, (neededOffs.get(emp.id) ?? 1) - 1);
    }
  }

  // 4. Assign WORK shifts per date (most-constrained processes first)
  const workCountByEmp = new Map<string, number>(world.employees.map((e) => [e.id, 0]));
  for (const emp of world.employees) {
    const empMap = grid.get(emp.id)!;
    for (const entry of empMap.values()) {
      if (entry.status === 'WORK') {
        workCountByEmp.set(emp.id, (workCountByEmp.get(emp.id) ?? 0) + 1);
      }
    }
  }

  for (const date of dates) {
    const idx = dateIdx.get(date)!;
    const daySlots = (slotsByDate.get(date) ?? []).filter(
      (s) => s.isOperating && s.requiredHeadcount > 0,
    );

    // Sort processes on this day by fewest available candidates relative to demand
    const sortedSlots = [...daySlots].sort((a, b) => {
      const availA = countPotentialAvailable(date, a.processId) - a.requiredHeadcount;
      const availB = countPotentialAvailable(date, b.processId) - b.requiredHeadcount;
      if (availA !== availB) return availA - availB;
      return a.processId.localeCompare(b.processId);
    });

    for (const slot of sortedSlots) {
      let currentAssigned = 0;
      for (const emp of world.employees) {
        const entry = grid.get(emp.id)!.get(date);
        if (entry?.status === 'WORK' && entry.processId === slot.processId) {
          currentAssigned += 1;
        }
      }

      while (currentAssigned < slot.requiredHeadcount) {
        const candidates = world.employees.filter((emp) => {
          const empMap = grid.get(emp.id)!;
          if (empMap.has(date)) return false;
          return getEmployeeAssignmentsOnDate(world.assignments, emp.id, date).some(
            (a) => a.processId === slot.processId,
          );
        });

        if (candidates.length === 0) break;

        candidates.sort((a, b) => {
          const empMapA = grid.get(a.id)!;
          const empMapB = grid.get(b.id)!;
          const maxConsecA = a.maxConsecutiveWorkingDays ?? defaultMaxConsec;
          const maxConsecB = b.maxConsecutiveWorkingDays ?? defaultMaxConsec;

          const streakA = streakLengthIfWorked(empMapA, dates, idx);
          const streakB = streakLengthIfWorked(empMapB, dates, idx);
          const withinLimitA = streakA <= maxConsecA ? 0 : 1;
          const withinLimitB = streakB <= maxConsecB ? 0 : 1;
          if (withinLimitA !== withinLimitB) return withinLimitA - withinLimitB;

          const assignA = getEmployeeAssignmentsOnDate(world.assignments, a.id, date).find(
            (x) => x.processId === slot.processId,
          );
          const assignB = getEmployeeAssignmentsOnDate(world.assignments, b.id, date).find(
            (x) => x.processId === slot.processId,
          );
          const primA = assignA?.isPrimary ? 0 : 1;
          const primB = assignB?.isPrimary ? 0 : 1;
          if (primA !== primB) return primA - primB;

          const totalA = workCountByEmp.get(a.id) ?? 0;
          const totalB = workCountByEmp.get(b.id) ?? 0;
          if (totalA !== totalB) return totalA - totalB;

          if (streakA !== streakB) return streakA - streakB;
          return a.id.localeCompare(b.id);
        });

        const chosen = candidates[0];
        const chosenMaxConsec = chosen.maxConsecutiveWorkingDays ?? defaultMaxConsec;
        const chosenStreak = streakLengthIfWorked(grid.get(chosen.id)!, dates, idx);
        // Do not silently violate consecutive-day limits if we can avoid it;
        // Wait: if someone is unscheduled (not WO) and this is the only way,
        // check if they would exceed maxConsec — if so, leave unscheduled or let repair handle it.
        if (chosenStreak > chosenMaxConsec) {
          break;
        }

        grid.get(chosen.id)!.set(date, {
          date,
          employeeId: chosen.id,
          status: 'WORK',
          processId: slot.processId,
          holidayId: slot.holidayId,
        });
        workCountByEmp.set(chosen.id, (workCountByEmp.get(chosen.id) ?? 0) + 1);
        currentAssigned += 1;
      }
    }

    // Fill remaining unscheduled employees on `date` with PH or IDLE
    for (const emp of world.employees) {
      const empMap = grid.get(emp.id)!;
      if (empMap.has(date)) continue;

      const holiday = findHolidayForPod(date, emp.podId, world.publicHolidays);
      const empAssignments = getEmployeeAssignmentsOnDate(world.assignments, emp.id, date);
      const anyAssignedProcessOpen = empAssignments.some((a) => {
        const s = slotByKey.get(`${date}::${a.processId}`);
        return Boolean(s?.isOperating);
      });

      if (holiday && !anyAssignedProcessOpen) {
        empMap.set(date, {
          date,
          employeeId: emp.id,
          status: 'PH',
          holidayId: holiday.id,
        });
      } else {
        empMap.set(date, {
          date,
          employeeId: emp.id,
          status: 'IDLE',
        });
      }
    }
  }

  // 5. Repair pass:
  //    (a) Fill uncovered demand by swapping unlocked WO with IDLE/excess days in the same week
  //    (b) Fix any remaining consecutive-day violations using IDLE replacements
  const countWorkForSlot = (date: ISODate, processId: string): number => {
    let count = 0;
    for (const emp of world.employees) {
      const entry = grid.get(emp.id)!.get(date);
      if (entry?.status === 'WORK' && entry.processId === processId) count += 1;
    }
    return count;
  };

  for (const week of weeks) {
    for (const date of week) {
      const daySlots = (slotsByDate.get(date) ?? []).filter(
        (s) => s.isOperating && s.requiredHeadcount > 0,
      );

      for (const slot of daySlots) {
        while (countWorkForSlot(date, slot.processId) < slot.requiredHeadcount) {
          let repaired = false;
          const idx = dateIdx.get(date)!;

          // Option 1: Use an IDLE or PH employee assigned to this process who respects maxConsec & weekly offs
          for (const emp of world.employees) {
            const empMap = grid.get(emp.id)!;
            const entry = empMap.get(date);
            if (!entry || entry.locked || (entry.status !== 'IDLE' && entry.status !== 'PH')) {
              continue;
            }
            const assigned = getEmployeeAssignmentsOnDate(world.assignments, emp.id, date).some(
              (a) => a.processId === slot.processId,
            );
            if (!assigned) continue;

            const maxConsec = emp.maxConsecutiveWorkingDays ?? defaultMaxConsec;
            const weeklyOffsReq = emp.weeklyOffsPerWeek ?? defaultWeeklyOffs;
            const maxWorkInWeek = Math.max(0, 7 - weeklyOffsReq);
            const weekWorkCount = week.filter((d) => empMap.get(d)?.status === 'WORK').length;

            if (weekWorkCount < maxWorkInWeek && streakLengthIfWorked(empMap, dates, idx) <= maxConsec) {
              empMap.set(date, {
                date,
                employeeId: emp.id,
                status: 'WORK',
                processId: slot.processId,
                holidayId: slot.holidayId,
              });
              repaired = true;
              break;
            }
          }
          if (repaired) continue;

          // Option 2: Swap an unlocked WO on `date` with an IDLE day in the same week
          for (const emp of world.employees) {
            const empMap = grid.get(emp.id)!;
            const entry = empMap.get(date);
            if (!entry || entry.locked || entry.status !== 'WO') continue;

            const assigned = getEmployeeAssignmentsOnDate(world.assignments, emp.id, date).some(
              (a) => a.processId === slot.processId,
            );
            if (!assigned) continue;

            const maxConsec = emp.maxConsecutiveWorkingDays ?? defaultMaxConsec;
            for (const altDate of week) {
              if (altDate === date) continue;
              const altEntry = empMap.get(altDate);
              if (!altEntry || altEntry.locked || altEntry.status !== 'IDLE') continue;

              // Tentatively swap WO(date) <-> IDLE(altDate) and WORK(date)
              empMap.set(date, {
                date,
                employeeId: emp.id,
                status: 'WORK',
                processId: slot.processId,
                holidayId: slot.holidayId,
              });
              empMap.set(altDate, {
                date: altDate,
                employeeId: emp.id,
                status: 'WO',
              });

              if (streakLengthIfWorked(empMap, dates, idx) <= maxConsec) {
                repaired = true;
                break;
              }

              // Revert if streak violated
              empMap.set(date, entry);
              empMap.set(altDate, altEntry);
            }
            if (repaired) break;
          }

          if (!repaired) break;
        }
      }
    }
  }

  // Flatten grid to sorted RosterEntry[]
  const entries: RosterEntry[] = [];
  for (const date of dates) {
    for (const emp of world.employees) {
      const entry = grid.get(emp.id)!.get(date);
      if (entry) entries.push(entry);
    }
  }

  const roster: Roster = { month, entries };
  const validation = validate(roster, world);

  return {
    roster,
    demand,
    validation,
    issues: validation.issues,
    isValid: validation.isValid,
  };
}
