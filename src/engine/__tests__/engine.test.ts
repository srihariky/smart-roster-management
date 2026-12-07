import { describe, expect, it } from 'vitest';
import {
  computeDemand,
  createSchedulingEngine,
  generateRoster,
  suggestReplacements,
  validate,
  type DayOfWeek,
  type RosterEntry,
  type SchedulingWorld,
} from '../index';

const ALL_DAYS: DayOfWeek[] = [0, 1, 2, 3, 4, 5, 6];
const WEEKDAYS: DayOfWeek[] = [1, 2, 3, 4, 5];

function makeBaseWorld(overrides: Partial<SchedulingWorld> = {}): SchedulingWorld {
  return {
    pods: [{ id: 'pod-1', name: 'Alpha Pod' }],
    brands: [{ id: 'brand-1', name: 'Acme Brand', podId: 'pod-1' }],
    processes: [],
    employees: [],
    assignments: [],
    publicHolidays: [],
    absences: [],
    ...overrides,
  };
}

describe('Scheduling Engine', () => {
  describe('Single-resource 365-day brand', () => {
    it('computes 31 operating days and reports unresolved UNCOVERED_DEMAND gaps instead of silently outputting an invalid roster', () => {
      const world = makeBaseWorld({
        processes: [
          {
            id: 'proc-365',
            brandId: 'brand-1',
            name: '24/7 Support',
            operatingCalendar: {
              mode: '365',
              operatingDays: ALL_DAYS,
              operatesOnPublicHolidays: true,
            },
            requiredHeadcount: 1,
          },
        ],
        employees: [{ id: 'emp-1', name: 'Alice', podId: 'pod-1' }],
        assignments: [
          { id: 'asg-1', employeeId: 'emp-1', processId: 'proc-365', isPrimary: true },
        ],
      });

      const engine = createSchedulingEngine(world);
      const demand = engine.computeDemand('2026-12');
      expect(demand.dates).toHaveLength(31);
      expect(demand.totalRequiredPersonDays).toBe(31);
      expect(demand.summaryByProcess['proc-365'].operatingDays).toBe(31);

      const result = engine.generateRoster('2026-12');

      // Cannot be valid with 1 employee covering 31 days while taking weekly offs
      expect(result.isValid).toBe(false);
      expect(result.validation.errorCount).toBeGreaterThan(0);

      const gapIssues = result.issues.filter((i) => i.code === 'UNCOVERED_DEMAND');
      expect(gapIssues.length).toBeGreaterThanOrEqual(4);
      for (const issue of gapIssues) {
        expect(issue.severity).toBe('error');
        expect(issue.explanation).toContain('24/7 Support');
        expect(issue.suggestedFixes.length).toBeGreaterThan(0);
      }

      // Employee's consecutive-day limit is still respected
      const consecIssues = result.issues.filter(
        (i) => i.code === 'CONSECUTIVE_DAYS_EXCEEDED',
      );
      expect(consecIssues).toHaveLength(0);
    });
  });

  describe('3-employee brand with one on leave', () => {
    it('covers a 365-day process (headcount 1) cleanly when 1 of 3 employees is on leave for the month', () => {
      const world = makeBaseWorld({
        processes: [
          {
            id: 'proc-365',
            brandId: 'brand-1',
            name: '365 Desk',
            operatingCalendar: {
              mode: '365',
              operatingDays: ALL_DAYS,
              operatesOnPublicHolidays: true,
            },
            requiredHeadcount: 1,
          },
        ],
        employees: [
          { id: 'emp-1', name: 'Alice', podId: 'pod-1' },
          { id: 'emp-2', name: 'Bob', podId: 'pod-1' },
          { id: 'emp-3', name: 'Charlie', podId: 'pod-1' },
        ],
        assignments: [
          { id: 'asg-1', employeeId: 'emp-1', processId: 'proc-365', isPrimary: true },
          { id: 'asg-2', employeeId: 'emp-2', processId: 'proc-365', isPrimary: true },
          { id: 'asg-3', employeeId: 'emp-3', processId: 'proc-365', isPrimary: true },
        ],
        absences: [
          {
            id: 'abs-1',
            employeeId: 'emp-3',
            startDate: '2026-12-01',
            endDate: '2026-12-31',
            type: 'leave',
            reason: 'Annual leave',
          },
        ],
      });

      const result = generateRoster('2026-12', [], world);
      expect(result.isValid).toBe(true);
      expect(result.validation.errorCount).toBe(0);

      const charlieEntries = result.roster.entries.filter((e) => e.employeeId === 'emp-3');
      expect(charlieEntries).toHaveLength(31);
      expect(charlieEntries.every((e) => e.status === 'LEAVE')).toBe(true);

      // Every day has at least 1 WORK entry for proc-365
      for (const date of result.demand.dates) {
        const working = result.roster.entries.filter(
          (e) => e.date === date && e.status === 'WORK' && e.processId === 'proc-365',
        );
        expect(working.length).toBe(1);
      }
    });

    it('surfaces UNCOVERED_DEMAND issues when headcount is 2 and 1 of 3 employees is on leave', () => {
      const world = makeBaseWorld({
        processes: [
          {
            id: 'proc-365-2',
            brandId: 'brand-1',
            name: 'Dual-Seat 365',
            operatingCalendar: {
              mode: '365',
              operatingDays: ALL_DAYS,
              operatesOnPublicHolidays: true,
            },
            requiredHeadcount: 2,
          },
        ],
        employees: [
          { id: 'emp-1', name: 'Alice', podId: 'pod-1' },
          { id: 'emp-2', name: 'Bob', podId: 'pod-1' },
          { id: 'emp-3', name: 'Charlie', podId: 'pod-1' },
        ],
        assignments: [
          { id: 'asg-1', employeeId: 'emp-1', processId: 'proc-365-2', isPrimary: true },
          { id: 'asg-2', employeeId: 'emp-2', processId: 'proc-365-2', isPrimary: true },
          { id: 'asg-3', employeeId: 'emp-3', processId: 'proc-365-2', isPrimary: true },
        ],
        absences: [
          {
            id: 'abs-1',
            employeeId: 'emp-3',
            startDate: '2026-12-01',
            endDate: '2026-12-31',
            type: 'leave',
          },
        ],
      });

      const result = generateRoster('2026-12', [], world);
      expect(result.isValid).toBe(false);
      const gaps = result.issues.filter((i) => i.code === 'UNCOVERED_DEMAND');
      expect(gaps.length).toBeGreaterThan(0);
    });
  });

  describe('Public holiday on a 365 process vs weekday process', () => {
    it('keeps 365 process operating on public holiday while closing weekday process', () => {
      const world = makeBaseWorld({
        processes: [
          {
            id: 'proc-365',
            brandId: 'brand-1',
            name: '365 Hotline',
            operatingCalendar: {
              mode: '365',
              operatingDays: ALL_DAYS,
              operatesOnPublicHolidays: true,
            },
            requiredHeadcount: 1,
          },
          {
            id: 'proc-weekday',
            brandId: 'brand-1',
            name: 'Weekday Backoffice',
            operatingCalendar: {
              mode: 'weekdays',
              operatingDays: WEEKDAYS,
              operatesOnPublicHolidays: false,
            },
            requiredHeadcount: 1,
          },
        ],
        employees: [
          { id: 'emp-1', name: 'Alice', podId: 'pod-1' },
          { id: 'emp-2', name: 'Bob', podId: 'pod-1' },
          { id: 'emp-3', name: 'Dana', podId: 'pod-1' },
        ],
        assignments: [
          { id: 'asg-1', employeeId: 'emp-1', processId: 'proc-365', isPrimary: true },
          { id: 'asg-2', employeeId: 'emp-2', processId: 'proc-365', isPrimary: true },
          { id: 'asg-3', employeeId: 'emp-3', processId: 'proc-weekday', isPrimary: true },
        ],
        publicHolidays: [
          { id: 'ph-xmas', date: '2026-12-25', name: 'Christmas Day' },
        ],
      });

      const demand = computeDemand('2026-12', world);
      const xmas365 = demand.slots.find(
        (s) => s.date === '2026-12-25' && s.processId === 'proc-365',
      );
      const xmasWeekday = demand.slots.find(
        (s) => s.date === '2026-12-25' && s.processId === 'proc-weekday',
      );

      expect(xmas365?.isOperating).toBe(true);
      expect(xmas365?.isPublicHoliday).toBe(true);
      expect(xmas365?.requiredHeadcount).toBe(1);

      expect(xmasWeekday?.isOperating).toBe(false);
      expect(xmasWeekday?.closedReason).toBe('PUBLIC_HOLIDAY');
      expect(xmasWeekday?.requiredHeadcount).toBe(0);

      const result = generateRoster('2026-12', [], world);
      expect(result.isValid).toBe(true);

      // Someone is working proc-365 on 2026-12-25
      const xmasWorkers365 = result.roster.entries.filter(
        (e) => e.date === '2026-12-25' && e.status === 'WORK' && e.processId === 'proc-365',
      );
      expect(xmasWorkers365).toHaveLength(1);

      // Info issue emitted for working on a public holiday
      const phInfo = result.issues.filter(
        (i) => i.code === 'PUBLIC_HOLIDAY_WORKED' && i.date === '2026-12-25',
      );
      expect(phInfo).toHaveLength(1);
      expect(phInfo[0].severity).toBe('info');

      // Dana (weekday-only) is marked PH on 2026-12-25
      const danaXmas = result.roster.entries.find(
        (e) => e.date === '2026-12-25' && e.employeeId === 'emp-3',
      );
      expect(danaXmas?.status).toBe('PH');
      expect(danaXmas?.holidayId).toBe('ph-xmas');

      // Manually scheduling Dana to WORK on closed weekday process on 2026-12-25 fails validation
      const invalidRoster = {
        month: '2026-12',
        entries: result.roster.entries.map((e) =>
          e.date === '2026-12-25' && e.employeeId === 'emp-3'
            ? { ...e, status: 'WORK' as const, processId: 'proc-weekday' }
            : e,
        ),
      };
      const badValidation = validate(invalidRoster, world);
      expect(badValidation.isValid).toBe(false);
      expect(badValidation.issues.some((i) => i.code === 'PROCESS_CLOSED_WORK')).toBe(true);
    });
  });

  describe('Consecutive-day limits and locked entries / repair pass', () => {
    it('flags CONSECUTIVE_DAYS_EXCEEDED when locked entries force more than maxConsecutiveWorkingDays', () => {
      const world = makeBaseWorld({
        processes: [
          {
            id: 'proc-365',
            brandId: 'brand-1',
            name: '365 Ops',
            operatingCalendar: {
              mode: '365',
              operatingDays: ALL_DAYS,
              operatesOnPublicHolidays: true,
            },
            requiredHeadcount: 1,
          },
        ],
        employees: [
          { id: 'emp-1', name: 'Alice', podId: 'pod-1', maxConsecutiveWorkingDays: 5 },
          { id: 'emp-2', name: 'Bob', podId: 'pod-1', maxConsecutiveWorkingDays: 5 },
        ],
        assignments: [
          { id: 'asg-1', employeeId: 'emp-1', processId: 'proc-365', isPrimary: true },
          { id: 'asg-2', employeeId: 'emp-2', processId: 'proc-365', isPrimary: true },
        ],
      });

      // Lock Alice to WORK for 6 consecutive days (exceeding her limit of 5)
      const lockedEntries: RosterEntry[] = [
        '2026-12-01',
        '2026-12-02',
        '2026-12-03',
        '2026-12-04',
        '2026-12-05',
        '2026-12-06',
      ].map((date) => ({
        date,
        employeeId: 'emp-1',
        status: 'WORK',
        processId: 'proc-365',
        locked: true,
      }));

      const result = generateRoster('2026-12', lockedEntries, world);
      expect(result.isValid).toBe(false);
      const consec = result.issues.filter(
        (i) => i.code === 'CONSECUTIVE_DAYS_EXCEEDED' && i.employeeId === 'emp-1',
      );
      expect(consec.length).toBeGreaterThanOrEqual(1);
      expect(consec[0].severity).toBe('error');
      expect(consec[0].suggestedFixes.length).toBeGreaterThan(0);
    });

    it('schedules around valid locked WO entries and keeps all streaks within maxConsecutiveWorkingDays', () => {
      const world = makeBaseWorld({
        processes: [
          {
            id: 'proc-365',
            brandId: 'brand-1',
            name: '365 Ops',
            operatingCalendar: {
              mode: '365',
              operatingDays: ALL_DAYS,
              operatesOnPublicHolidays: true,
            },
            requiredHeadcount: 1,
          },
        ],
        employees: [
          { id: 'emp-1', name: 'Alice', podId: 'pod-1', maxConsecutiveWorkingDays: 6 },
          { id: 'emp-2', name: 'Bob', podId: 'pod-1', maxConsecutiveWorkingDays: 6 },
        ],
        assignments: [
          { id: 'asg-1', employeeId: 'emp-1', processId: 'proc-365', isPrimary: true },
          { id: 'asg-2', employeeId: 'emp-2', processId: 'proc-365', isPrimary: true },
        ],
      });

      const lockedEntries: RosterEntry[] = [
        { date: '2026-12-05', employeeId: 'emp-1', status: 'WO', locked: true },
      ];

      const result = generateRoster('2026-12', lockedEntries, world);
      expect(result.isValid).toBe(true);

      const lockedDay = result.roster.entries.find(
        (e) => e.date === '2026-12-05' && e.employeeId === 'emp-1',
      );
      expect(lockedDay?.status).toBe('WO');
      expect(lockedDay?.locked).toBe(true);

      const bobLockedDay = result.roster.entries.find(
        (e) => e.date === '2026-12-05' && e.employeeId === 'emp-2',
      );
      expect(bobLockedDay?.status).toBe('WORK');
    });

    it('adding a leave for the sole employee of a 365-day brand with no backup produces a coverage error and empty suggestions with a clear explanation', () => {
      const world = makeBaseWorld({
        processes: [
          {
            id: 'proc-365',
            brandId: 'brand-1',
            name: 'Solo 365 Desk',
            operatingCalendar: {
              mode: '365',
              operatingDays: ALL_DAYS,
              operatesOnPublicHolidays: true,
            },
            requiredHeadcount: 1,
          },
        ],
        employees: [{ id: 'emp-1', name: 'Alice', podId: 'pod-1' }],
        assignments: [
          { id: 'asg-1', employeeId: 'emp-1', processId: 'proc-365', isPrimary: true },
        ],
      });

      const initial = generateRoster('2026-12', [], world);
      const workDay = initial.roster.entries.find(
        (e) => e.employeeId === 'emp-1' && e.status === 'WORK',
      );
      expect(workDay).toBeDefined();
      const targetDate = workDay!.date;

      const updatedWorld: SchedulingWorld = {
        ...world,
        absences: [
          {
            id: 'abs-solo',
            employeeId: 'emp-1',
            startDate: targetDate,
            endDate: targetDate,
            type: 'leave',
          },
        ],
      };

      const updatedRoster = {
        month: '2026-12',
        entries: initial.roster.entries.map((e) =>
          e.employeeId === 'emp-1' && e.date === targetDate
            ? { ...e, status: 'LEAVE' as const, processId: undefined, absenceId: 'abs-solo' }
            : e,
        ),
      };

      const validation = validate(updatedRoster, updatedWorld);
      const gapIssue = validation.issues.find(
        (i) => i.code === 'UNCOVERED_DEMAND' && i.date === targetDate,
      );
      expect(gapIssue).toBeDefined();
      expect(gapIssue?.severity).toBe('error');
      expect(gapIssue?.explanation).toContain('Solo 365 Desk');

      const suggestions = suggestReplacements(updatedRoster, gapIssue!, updatedWorld);
      expect(suggestions).toEqual([]);
    });
  });
});
