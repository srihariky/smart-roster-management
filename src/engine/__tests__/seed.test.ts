import { describe, expect, it } from 'vitest';
import {
  createSeedWorld,
  INTENTIONAL_CONFLICT_BRAND_ID,
  RESOLVED_365_BRAND_ID,
  SEED_TARGET_MONTH,
} from '../../data/seed';
import {
  createSchedulingEngine,
  generateRoster,
  suggestReplacements,
  validate,
  type DayOfWeek,
  type Roster,
  type SchedulingWorld,
} from '../index';

describe('Seed dataset & change-handling flow', () => {
  it('runs full seed-data generation in under 2 seconds with no ERROR except the intentional brand-01 conflict', () => {
    const world = createSeedWorld();
    expect(world.pods).toHaveLength(4);
    expect(world.pods.every((p) => Boolean(p.leadEmployeeId))).toBe(true);
    expect(world.brands).toHaveLength(24);
    expect(world.employees).toHaveLength(36);

    const start = performance.now();
    const result = generateRoster(SEED_TARGET_MONTH, [], world);
    const elapsedMs = performance.now() - start;

    expect(elapsedMs).toBeLessThan(2000);

    const errors = result.issues.filter((i) => i.severity === 'error');
    expect(errors.length).toBeGreaterThan(0);

    // Every error must belong to the intentional single-resource 365-day brand without backup
    for (const err of errors) {
      expect(err.brandId).toBe(INTENTIONAL_CONFLICT_BRAND_ID);
      expect(err.code).toBe('UNCOVERED_DEMAND');
    }

    // The resolved 365-day single-resource brand with floater backup must have 0 errors
    const resolvedBrandErrors = errors.filter((i) => i.brandId === RESOLVED_365_BRAND_ID);
    expect(resolvedBrandErrors).toHaveLength(0);
  });

  it('handles change flow: add leave -> re-validate -> see new gap -> get ranked replacement suggestions', () => {
    const world = createSeedWorld();
    const engine = createSchedulingEngine(world);
    const initial = engine.generateRoster(SEED_TARGET_MONTH);

    // Pick a day where Specialist 03 (emp-03, brand-03) is scheduled to WORK
    const workEntry = initial.roster.entries.find(
      (e) => e.employeeId === 'emp-03' && e.status === 'WORK',
    );
    expect(workEntry).toBeDefined();
    const targetDate = workEntry!.date;

    // Add a new leave for emp-03 on targetDate and mark them LEAVE in the roster
    const updatedWorld: SchedulingWorld = {
      ...world,
      absences: [
        ...world.absences,
        {
          id: 'abs-new',
          employeeId: 'emp-03',
          startDate: targetDate,
          endDate: targetDate,
          type: 'sick',
          reason: 'Sudden sick leave',
        },
      ],
    };

    // 1) Re-validate before updating roster -> ABSENCE_CONFLICT
    const conflictValidation = validate(initial.roster, updatedWorld);
    const absenceConflict = conflictValidation.issues.find(
      (i) => i.code === 'ABSENCE_CONFLICT' && i.employeeId === 'emp-03' && i.date === targetDate,
    );
    expect(absenceConflict).toBeDefined();
    expect(absenceConflict?.severity).toBe('error');

    // 2) Update emp-03 to LEAVE on targetDate -> re-validate -> UNCOVERED_DEMAND gap
    const updatedRoster: Roster = {
      ...initial.roster,
      entries: initial.roster.entries.map((e) =>
        e.employeeId === 'emp-03' && e.date === targetDate
          ? { ...e, status: 'LEAVE', processId: undefined, absenceId: 'abs-new' }
          : e,
      ),
    };
    const gapValidation = validate(updatedRoster, updatedWorld);
    const newGap = gapValidation.issues.find(
      (i) =>
        i.code === 'UNCOVERED_DEMAND' &&
        i.processId === 'proc-03' &&
        i.date === targetDate,
    );
    expect(newGap).toBeDefined();

    // 3) Get ranked replacement suggestions
    const suggestions = suggestReplacements(updatedRoster, newGap!, updatedWorld);
    expect(suggestions.length).toBeGreaterThan(0);
    expect(suggestions[0].rank).toBe(1);
    // Ranks should be strictly increasing and ordered by tierPriority
    for (let i = 1; i < suggestions.length; i++) {
      expect(suggestions[i].rank).toBe(i + 1);
      expect(suggestions[i].tierPriority).toBeGreaterThanOrEqual(
        suggestions[i - 1].tierPriority,
      );
    }
  });

  it('emits OVER_ALLOCATED (error) and PREFERENCE_VIOLATED (warning)', () => {
    const ALL_DAYS: DayOfWeek[] = [0, 1, 2, 3, 4, 5, 6];
    const world: SchedulingWorld = {
      pods: [{ id: 'pod-1', name: 'Pod 1' }],
      brands: [{ id: 'b-1', name: 'Brand 1', podId: 'pod-1' }],
      processes: [
        {
          id: 'p-1',
          brandId: 'b-1',
          name: 'Proc 1',
          operatingCalendar: { mode: 'ALL_365', operatingDays: ALL_DAYS, operatesOnPublicHolidays: true },
          requiredHeadcount: 1,
        },
        {
          id: 'p-2',
          brandId: 'b-1',
          name: 'Proc 2',
          operatingCalendar: { mode: 'ALL_365', operatingDays: ALL_DAYS, operatesOnPublicHolidays: true },
          requiredHeadcount: 1,
        },
      ],
      employees: [
        {
          id: 'e-1',
          name: 'Alice',
          podId: 'pod-1',
          preferredWeeklyOffDays: [0], // Prefers Sunday
        },
      ],
      assignments: [
        { id: 'a-1', employeeId: 'e-1', processId: 'p-1', isPrimary: true },
        { id: 'a-2', employeeId: 'e-1', processId: 'p-2', isPrimary: true },
      ],
      publicHolidays: [],
      absences: [],
    };

    const roster: Roster = {
      month: '2026-12',
      entries: [
        // Double-allocated to p-1 and p-2 on 2026-12-07 (Monday)
        { date: '2026-12-07', employeeId: 'e-1', status: 'WORK', processId: 'p-1' },
        { date: '2026-12-07', employeeId: 'e-1', status: 'WORK', processId: 'p-2' },
        // WO on Wednesday 2026-12-09 instead of preferred Sunday 2026-12-13
        { date: '2026-12-08', employeeId: 'e-1', status: 'WORK', processId: 'p-1' },
        { date: '2026-12-09', employeeId: 'e-1', status: 'WO' },
        { date: '2026-12-10', employeeId: 'e-1', status: 'WORK', processId: 'p-1' },
        { date: '2026-12-11', employeeId: 'e-1', status: 'WORK', processId: 'p-1' },
        { date: '2026-12-12', employeeId: 'e-1', status: 'WORK', processId: 'p-1' },
        { date: '2026-12-13', employeeId: 'e-1', status: 'WORK', processId: 'p-1' },
      ],
    };

    const res = validate(roster, world);
    const overAllocated = res.issues.find((i) => i.code === 'OVER_ALLOCATED');
    expect(overAllocated).toBeDefined();
    expect(overAllocated?.severity).toBe('error');

    const prefViolated = res.issues.find((i) => i.code === 'PREFERENCE_VIOLATED');
    expect(prefViolated).toBeDefined();
    expect(prefViolated?.severity).toBe('warning');
  });
});
