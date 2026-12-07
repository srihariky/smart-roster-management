import { getMonthDates, groupDatesIntoWeeks, isDateInRange } from './dateUtils';
import type {
  ISODate,
  Process,
  ReplacementCandidate,
  ReplacementTier,
  Roster,
  RosterEntry,
  SchedulingWorld,
  ValidationIssue,
} from './types';
import { DEFAULT_MAX_CONSECUTIVE_DAYS } from './validator';

function projectedStreakIfWorked(
  empMap: Map<ISODate, RosterEntry>,
  dates: ISODate[],
  targetIdx: number,
): number {
  let len = 1;
  for (let i = targetIdx - 1; i >= 0; i--) {
    if (empMap.get(dates[i])?.status === 'WORK') len++;
    else break;
  }
  for (let i = targetIdx + 1; i < dates.length; i++) {
    if (empMap.get(dates[i])?.status === 'WORK') len++;
    else break;
  }
  return len;
}

/**
 * Ranks replacement candidates for a roster issue (e.g. UNCOVERED_DEMAND, ABSENCE_CONFLICT):
 * 1. SAME_BRAND_OTHER_PROCESS: assigned to another process in the same brand, currently IDLE/PH
 * 2. SAME_POD_BACKUP: same pod with backup/secondary assignment, currently IDLE/PH
 * 3. SWAPPABLE_WEEKLY_OFF: currently on unlocked WO on targetDate with an IDLE day in the same week
 * 4. UNDER_CONSECUTIVE_LIMIT: any other available employee under their consecutive-day limit
 */
export function suggestReplacements(
  roster: Roster,
  issue: ValidationIssue,
  world: SchedulingWorld,
): ReplacementCandidate[] {
  const targetDate = issue.date;
  const targetProcessId = issue.processId;
  if (!targetDate) return [];

  const dates = getMonthDates(roster.month);
  const dateIdx = new Map<ISODate, number>(dates.map((d, i) => [d, i]));
  const targetIdx = dateIdx.get(targetDate);
  if (targetIdx === undefined) return [];

  const weeks = groupDatesIntoWeeks(dates);
  const targetWeek = weeks.find((w) => w.includes(targetDate)) ?? [];

  const processById = new Map<string, Process>(world.processes.map((p) => [p.id, p]));
  const targetProcess = targetProcessId ? processById.get(targetProcessId) : undefined;
  const targetBrandId = issue.brandId ?? targetProcess?.brandId;
  const targetBrand = world.brands.find((b) => b.id === targetBrandId);
  const targetPodId = targetBrand?.podId;

  const defaultMaxConsec =
    world.config?.defaultMaxConsecutiveWorkingDays ?? DEFAULT_MAX_CONSECUTIVE_DAYS;

  const entriesByEmpDate = new Map<string, Map<ISODate, RosterEntry>>();
  for (const emp of world.employees) {
    entriesByEmpDate.set(emp.id, new Map());
  }
  for (const entry of roster.entries) {
    entriesByEmpDate.get(entry.employeeId)?.set(entry.date, entry);
  }

  const candidates: Array<Omit<ReplacementCandidate, 'rank'>> = [];

  for (const emp of world.employees) {
    if (emp.id === issue.employeeId && issue.code !== 'UNCOVERED_DEMAND') continue;

    const empMap = entriesByEmpDate.get(emp.id)!;
    const currentEntry = empMap.get(targetDate);
    const currentStatus = currentEntry?.status ?? 'UNSCHEDULED';

    // Cannot use employees on LEAVE, already WORKing the target process, or locked
    if (currentStatus === 'LEAVE') continue;
    if (currentEntry?.locked) continue;
    if (currentStatus === 'WORK' && currentEntry?.processId === targetProcessId) continue;

    const maxConsec = emp.maxConsecutiveWorkingDays ?? defaultMaxConsec;
    const projected = projectedStreakIfWorked(empMap, dates, targetIdx);
    if (projected > maxConsec) continue;

    const activeAssignments = world.assignments.filter(
      (a) => a.employeeId === emp.id && isDateInRange(targetDate, a.startDate, a.endDate),
    );

    const isSameBrandOtherProcess =
      Boolean(targetBrandId) &&
      activeAssignments.some((a) => {
        const proc = processById.get(a.processId);
        return proc?.brandId === targetBrandId && a.processId !== targetProcessId;
      });

    const isSamePodBackup =
      Boolean(targetPodId) &&
      emp.podId === targetPodId &&
      activeAssignments.some(
        (a) => a.isPrimary === false || a.processId === targetProcessId,
      );

    let tier: ReplacementTier | null = null;
    let tierPriority: 1 | 2 | 3 | 4 = 4;
    let swapDate: ISODate | undefined;
    let reason = '';

    if (
      (currentStatus === 'IDLE' || currentStatus === 'PH' || currentStatus === 'UNSCHEDULED') &&
      isSameBrandOtherProcess
    ) {
      tier = 'SAME_BRAND_OTHER_PROCESS';
      tierPriority = 1;
      reason = `Assigned to another process in the same brand and currently ${currentStatus} on ${targetDate}.`;
    } else if (
      (currentStatus === 'IDLE' || currentStatus === 'PH' || currentStatus === 'UNSCHEDULED') &&
      isSamePodBackup
    ) {
      tier = 'SAME_POD_BACKUP';
      tierPriority = 2;
      reason = `Same-pod backup/floater (${currentStatus} on ${targetDate}).`;
    } else if (currentStatus === 'WO') {
      const swappableDay = targetWeek.find((d) => {
        if (d === targetDate) return false;
        const alt = empMap.get(d);
        return alt && !alt.locked && alt.status === 'IDLE';
      });
      if (swappableDay) {
        tier = 'SWAPPABLE_WEEKLY_OFF';
        tierPriority = 3;
        swapDate = swappableDay;
        reason = `Can swap weekly off from ${targetDate} to ${swappableDay} (currently IDLE).`;
      }
    } else if (currentStatus === 'IDLE' || currentStatus === 'PH' || currentStatus === 'UNSCHEDULED') {
      tier = 'UNDER_CONSECUTIVE_LIMIT';
      tierPriority = 4;
      reason = `Available (${currentStatus}) and under consecutive-day limit (${projected}/${maxConsec}).`;
    }

    // Also allow same-pod/same-brand employees who are under consecutive limit if not already matched
    if (!tier && currentStatus === 'WORK' && isSameBrandOtherProcess) {
      // Already working another process on the same brand — not free without leaving that process
      continue;
    }

    if (tier) {
      candidates.push({
        employeeId: emp.id,
        employeeName: emp.name,
        podId: emp.podId,
        tier,
        tierPriority,
        currentStatus,
        projectedConsecutiveDays: projected,
        maxConsecutiveWorkingDays: maxConsec,
        swapDate,
        reason,
      });
    }
  }

  candidates.sort((a, b) => {
    if (a.tierPriority !== b.tierPriority) return a.tierPriority - b.tierPriority;
    if (a.projectedConsecutiveDays !== b.projectedConsecutiveDays) {
      return a.projectedConsecutiveDays - b.projectedConsecutiveDays;
    }
    return a.employeeId.localeCompare(b.employeeId);
  });

  return candidates.map((c, idx) => ({
    ...c,
    rank: idx + 1,
  }));
}
