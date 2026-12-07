import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { createSeedWorld, SEED_TARGET_MONTH } from '../data/seed';
import {
  computeDemand,
  generateRoster,
  suggestReplacements,
  validate,
  type Absence,
  type DemandResult,
  type ISODate,
  type ReplacementCandidate,
  type Roster,
  type RosterEntry,
  type RosterEntryStatus,
  type SchedulingWorld,
  type ValidationIssue,
  type ValidationResult,
  type YearMonth,
} from '../engine';

export type AppTab = 'Company' | 'Pod' | 'Brand' | 'Process' | 'Employee' | 'Settings';

export interface IssueDiff {
  added: ValidationIssue[];
  resolved: ValidationIssue[];
  summary: string;
}

export interface ChangeFlowResult {
  employeeId: string;
  startDate: ISODate;
  endDate: ISODate;
  entryType: 'LEAVE' | 'COMP_OFF';
  beforeErrorCount: number;
  afterErrorCount: number;
  newIssues: ValidationIssue[];
  gapSuggestions: Array<{
    issue: ValidationIssue;
    candidates: ReplacementCandidate[];
  }>;
}

function issueSignature(issue: ValidationIssue): string {
  return [
    issue.code,
    issue.date ?? '',
    issue.weekStartDate ?? '',
    issue.employeeId ?? '',
    issue.processId ?? '',
  ].join('::');
}

function computeIssueDiff(
  prevIssues: ValidationIssue[],
  nextIssues: ValidationIssue[],
  summary: string,
): IssueDiff {
  const prevMap = new Map(prevIssues.map((i) => [issueSignature(i), i]));
  const nextMap = new Map(nextIssues.map((i) => [issueSignature(i), i]));

  const added: ValidationIssue[] = [];
  for (const [sig, issue] of nextMap.entries()) {
    if (!prevMap.has(sig)) added.push(issue);
  }

  const resolved: ValidationIssue[] = [];
  for (const [sig, issue] of prevMap.entries()) {
    if (!nextMap.has(sig)) resolved.push(issue);
  }

  return { added, resolved, summary };
}

function buildInitialState() {
  const world = createSeedWorld();
  const month = SEED_TARGET_MONTH;
  const generated = generateRoster(month, [], world);
  return {
    world,
    month,
    roster: generated.roster,
    demand: generated.demand,
    validation: generated.validation,
  };
}

export interface UndoSnapshot {
  roster: Roster;
  absences: Absence[];
}

const MAX_UNDO_HISTORY = 20;

function pushHistory(
  history: UndoSnapshot[],
  roster: Roster,
  absences: Absence[],
): UndoSnapshot[] {
  const next = [...history, { roster, absences }];
  return next.length > MAX_UNDO_HISTORY
    ? next.slice(next.length - MAX_UNDO_HISTORY)
    : next;
}

export interface RosterStoreState {
  world: SchedulingWorld;
  month: YearMonth;
  roster: Roster;
  demand: DemandResult;
  validation: ValidationResult;
  history: UndoSnapshot[];

  activeTab: AppTab;
  selectedCell: { employeeId: string; date: ISODate } | null;
  highlightedCell: { employeeId: string; date: ISODate } | null;
  lastEditDiff: IssueDiff | null;
  changeFlowResult: ChangeFlowResult | null;
  configDirty: boolean;

  setActiveTab: (tab: AppTab) => void;
  setMonth: (month: YearMonth) => void;
  generate: () => void;
  resetToSampleData: () => void;
  selectCell: (cell: { employeeId: string; date: ISODate } | null) => void;
  jumpToCell: (employeeId: string, date: ISODate) => void;
  updateCell: (
    employeeId: string,
    date: ISODate,
    updates: { status: RosterEntryStatus; processId?: string; locked?: boolean },
  ) => void;
  clearEditDiff: () => void;
  applyAbsenceChange: (params: {
    employeeId: string;
    startDate: ISODate;
    endDate: ISODate;
    entryType: 'LEAVE' | 'COMP_OFF';
  }) => void;
  applyReplacementFix: (issue: ValidationIssue, candidate: ReplacementCandidate) => void;
  regenerateAffectedDays: (startDate: ISODate, endDate: ISODate) => void;
  clearChangeFlowResult: () => void;
  undo: () => void;
  addEmployee: (params: { name: string; podId: string }) => void;
  updateEmployee: (employeeId: string, params: { name: string; podId: string }) => void;
  removeEmployee: (employeeId: string) => void;
  addAssignment: (params: {
    employeeId: string;
    processId: string;
    isPrimary: boolean;
    allocationPercent: number;
  }) => void;
  removeAssignment: (assignmentId: string) => void;
  addHoliday: (params: { date: ISODate; name: string; podId?: string }) => void;
  removeHoliday: (holidayId: string) => void;
}

const initial = buildInitialState();

export const useRosterStore = create<RosterStoreState>()(
  persist(
    (set, get) => ({
      ...initial,
      history: [],
      activeTab: 'Company',
      selectedCell: null,
      highlightedCell: null,
      lastEditDiff: null,
      changeFlowResult: null,
      configDirty: false,

      setActiveTab: (tab) => set({ activeTab: tab }),

      setMonth: (month) => {
        const { world } = get();
        const generated = generateRoster(month, [], world);
        set({
          month,
          roster: generated.roster,
          demand: generated.demand,
          validation: generated.validation,
          history: [],
          selectedCell: null,
          highlightedCell: null,
          lastEditDiff: null,
          changeFlowResult: null,
          configDirty: false,
        });
      },

      generate: () => {
        const { month, roster, world, history } = get();
        const lockedEntries: RosterEntry[] =
          roster.month === month ? roster.entries.filter((e) => e.locked) : [];
        const generated = generateRoster(month, lockedEntries, world);
        set({
          roster: generated.roster,
          demand: generated.demand,
          validation: generated.validation,
          history: pushHistory(history, roster, world.absences),
          lastEditDiff: null,
          configDirty: false,
        });
      },

      resetToSampleData: () => {
        const fresh = buildInitialState();
        set({
          ...fresh,
          history: [],
          activeTab: 'Company',
          selectedCell: null,
          highlightedCell: null,
          lastEditDiff: null,
          changeFlowResult: null,
          configDirty: false,
        });
      },

      selectCell: (cell) => set({ selectedCell: cell }),

      jumpToCell: (employeeId, date) =>
        set({
          activeTab: 'Company',
          selectedCell: { employeeId, date },
          highlightedCell: { employeeId, date },
        }),

      updateCell: (employeeId, date, updates) => {
        const { roster, world, validation, month, history } = get();
        const existingIdx = roster.entries.findIndex(
          (e) => e.employeeId === employeeId && e.date === date,
        );

        const nextEntry: RosterEntry = {
          date,
          employeeId,
          status: updates.status,
          processId: updates.status === 'WORK' ? updates.processId : undefined,
          locked: updates.locked ?? true,
        };

        const nextEntries = [...roster.entries];
        if (existingIdx >= 0) {
          nextEntries[existingIdx] = nextEntry;
        } else {
          nextEntries.push(nextEntry);
        }

        const nextRoster: Roster = { month, entries: nextEntries };
        const nextValidation = validate(nextRoster, world);
        const nextDemand = computeDemand(month, world);
        const empName =
          world.employees.find((e) => e.id === employeeId)?.name ?? employeeId;
        const diff = computeIssueDiff(
          validation.issues,
          nextValidation.issues,
          `${empName} on ${date} → ${updates.status}${nextEntry.processId ? ` (${nextEntry.processId})` : ''}`,
        );

        set({
          roster: nextRoster,
          demand: nextDemand,
          validation: nextValidation,
          history: pushHistory(history, roster, world.absences),
          lastEditDiff: diff,
        });
      },

      clearEditDiff: () => set({ lastEditDiff: null }),

      clearChangeFlowResult: () => set({ changeFlowResult: null }),

      applyAbsenceChange: ({ employeeId, startDate, endDate, entryType }) => {
        const { world, roster, validation, month, history } = get();
        const beforeErrorCount = validation.errorCount;

        const newAbsence: Absence = {
          id: `abs-ui-${Date.now()}`,
          employeeId,
          startDate,
          endDate,
          type: entryType === 'COMP_OFF' ? 'comp_off' : 'leave',
          reason: entryType === 'COMP_OFF' ? 'Compensatory off' : 'Added leave',
        };

        const nextWorld: SchedulingWorld = {
          ...world,
          absences: [...world.absences, newAbsence],
        };

        const nextEntries = roster.entries.map((e) => {
          if (e.employeeId === employeeId && e.date >= startDate && e.date <= endDate) {
            return {
              ...e,
              status: entryType,
              processId: undefined,
              absenceId: newAbsence.id,
              locked: true,
            };
          }
          return e;
        });

        const nextRoster: Roster = { month, entries: nextEntries };
        const nextValidation = validate(nextRoster, nextWorld);
        const diff = computeIssueDiff(
          validation.issues,
          nextValidation.issues,
          `Added ${entryType} for ${employeeId} (${startDate}..${endDate})`,
        );

        const gapIssues = diff.added.filter((i) => i.code === 'UNCOVERED_DEMAND');
        const gapSuggestions = gapIssues.map((issue) => ({
          issue,
          candidates: suggestReplacements(nextRoster, issue, nextWorld),
        }));

        set({
          world: nextWorld,
          roster: nextRoster,
          validation: nextValidation,
          history: pushHistory(history, roster, world.absences),
          changeFlowResult: {
            employeeId,
            startDate,
            endDate,
            entryType,
            beforeErrorCount,
            afterErrorCount: nextValidation.errorCount,
            newIssues: diff.added,
            gapSuggestions,
          },
        });
      },

      applyReplacementFix: (issue, candidate) => {
        const { roster, world, month, changeFlowResult, history } = get();
        if (!issue.date || !issue.processId) return;

        const nextEntries = roster.entries.map((e) => {
          if (e.employeeId === candidate.employeeId && e.date === issue.date) {
            return {
              ...e,
              status: 'WORK' as const,
              processId: issue.processId,
              locked: true,
            };
          }
          if (
            candidate.swapDate &&
            e.employeeId === candidate.employeeId &&
            e.date === candidate.swapDate
          ) {
            return {
              ...e,
              status: 'WO' as const,
              processId: undefined,
              locked: true,
            };
          }
          return e;
        });

        const nextRoster: Roster = { month, entries: nextEntries };
        const nextValidation = validate(nextRoster, world);

        let nextChangeResult = changeFlowResult;
        if (changeFlowResult) {
          const remainingGaps = nextValidation.issues.filter(
            (i) =>
              i.code === 'UNCOVERED_DEMAND' &&
              i.date &&
              i.date >= changeFlowResult.startDate &&
              i.date <= changeFlowResult.endDate,
          );
          nextChangeResult = {
            ...changeFlowResult,
            afterErrorCount: nextValidation.errorCount,
            gapSuggestions: remainingGaps.map((g) => ({
              issue: g,
              candidates: suggestReplacements(nextRoster, g, world),
            })),
          };
        }

        set({
          roster: nextRoster,
          validation: nextValidation,
          history: pushHistory(history, roster, world.absences),
          changeFlowResult: nextChangeResult,
        });
      },

      regenerateAffectedDays: (startDate, endDate) => {
        const { roster, world, month, changeFlowResult, history } = get();
        const lockedEntries = roster.entries
          .filter(
            (e) =>
              e.date < startDate ||
              e.date > endDate ||
              e.status === 'LEAVE' ||
              e.status === 'COMP_OFF' ||
              e.locked,
          )
          .map((e) => ({ ...e, locked: true }));

        const generated = generateRoster(month, lockedEntries, world);

        let nextChangeResult = changeFlowResult;
        if (changeFlowResult) {
          const remainingGaps = generated.validation.issues.filter(
            (i) =>
              i.code === 'UNCOVERED_DEMAND' &&
              i.date &&
              i.date >= startDate &&
              i.date <= endDate,
          );
          nextChangeResult = {
            ...changeFlowResult,
            afterErrorCount: generated.validation.errorCount,
            gapSuggestions: remainingGaps.map((g) => ({
              issue: g,
              candidates: suggestReplacements(generated.roster, g, world),
            })),
          };
        }

        set({
          roster: generated.roster,
          demand: generated.demand,
          validation: generated.validation,
          history: pushHistory(history, roster, world.absences),
          changeFlowResult: nextChangeResult,
        });
      },

      undo: () => {
        const { history, world, month } = get();
        if (history.length === 0) return;
        const previous = history[history.length - 1];
        const nextHistory = history.slice(0, history.length - 1);
        const nextWorld: SchedulingWorld = {
          ...world,
          absences: previous.absences,
        };
        const nextDemand = computeDemand(month, nextWorld);
        const nextValidation = validate(previous.roster, nextWorld);

        set({
          world: nextWorld,
          roster: previous.roster,
          demand: nextDemand,
          validation: nextValidation,
          history: nextHistory,
          lastEditDiff: null,
          changeFlowResult: null,
        });
      },

      addEmployee: ({ name, podId }) => {
        const { world, roster, month } = get();
        const id = `emp-custom-${Date.now()}`;
        const nextWorld: SchedulingWorld = {
          ...world,
          employees: [...world.employees, { id, name: name.trim(), podId }],
        };
        const nextDemand = computeDemand(month, nextWorld);
        const nextValidation = validate(roster, nextWorld);
        set({
          world: nextWorld,
          demand: nextDemand,
          validation: nextValidation,
          configDirty: true,
        });
      },

      updateEmployee: (employeeId, { name, podId }) => {
        const { world, roster, month } = get();
        const nextWorld: SchedulingWorld = {
          ...world,
          employees: world.employees.map((e) =>
            e.id === employeeId ? { ...e, name: name.trim(), podId } : e,
          ),
        };
        const nextDemand = computeDemand(month, nextWorld);
        const nextValidation = validate(roster, nextWorld);
        set({
          world: nextWorld,
          demand: nextDemand,
          validation: nextValidation,
          configDirty: true,
        });
      },

      removeEmployee: (employeeId) => {
        const { world, roster, month } = get();
        const nextWorld: SchedulingWorld = {
          ...world,
          employees: world.employees.filter((e) => e.id !== employeeId),
          assignments: world.assignments.filter((a) => a.employeeId !== employeeId),
          absences: world.absences.filter((a) => a.employeeId !== employeeId),
        };
        const nextRoster: Roster = {
          ...roster,
          entries: roster.entries.filter((e) => e.employeeId !== employeeId),
        };
        const nextDemand = computeDemand(month, nextWorld);
        const nextValidation = validate(nextRoster, nextWorld);
        set({
          world: nextWorld,
          roster: nextRoster,
          demand: nextDemand,
          validation: nextValidation,
          configDirty: true,
        });
      },

      addAssignment: ({ employeeId, processId, isPrimary, allocationPercent }) => {
        const { world, roster, month } = get();
        const id = `asg-custom-${Date.now()}`;
        const nextWorld: SchedulingWorld = {
          ...world,
          assignments: [
            ...world.assignments,
            { id, employeeId, processId, isPrimary, allocationPercent },
          ],
        };
        const nextDemand = computeDemand(month, nextWorld);
        const nextValidation = validate(roster, nextWorld);
        set({
          world: nextWorld,
          demand: nextDemand,
          validation: nextValidation,
          configDirty: true,
        });
      },

      removeAssignment: (assignmentId) => {
        const { world, roster, month } = get();
        const nextWorld: SchedulingWorld = {
          ...world,
          assignments: world.assignments.filter((a) => a.id !== assignmentId),
        };
        const nextDemand = computeDemand(month, nextWorld);
        const nextValidation = validate(roster, nextWorld);
        set({
          world: nextWorld,
          demand: nextDemand,
          validation: nextValidation,
          configDirty: true,
        });
      },

      addHoliday: ({ date, name, podId }) => {
        const { world, roster, month } = get();
        const id = `ph-custom-${Date.now()}`;
        const nextWorld: SchedulingWorld = {
          ...world,
          publicHolidays: [
            ...world.publicHolidays,
            { id, date, name: name.trim(), podId: podId || undefined },
          ],
        };
        const nextDemand = computeDemand(month, nextWorld);
        const nextValidation = validate(roster, nextWorld);
        set({
          world: nextWorld,
          demand: nextDemand,
          validation: nextValidation,
          configDirty: true,
        });
      },

      removeHoliday: (holidayId) => {
        const { world, roster, month } = get();
        const nextWorld: SchedulingWorld = {
          ...world,
          publicHolidays: world.publicHolidays.filter((h) => h.id !== holidayId),
        };
        const nextDemand = computeDemand(month, nextWorld);
        const nextValidation = validate(roster, nextWorld);
        set({
          world: nextWorld,
          demand: nextDemand,
          validation: nextValidation,
          configDirty: true,
        });
      },
    }),
    {
      name: 'roster-scheduler-store-v1',
      partialize: (state) => ({
        world: state.world,
        month: state.month,
        roster: state.roster,
        demand: state.demand,
        validation: state.validation,
      }),
    },
  ),
);
