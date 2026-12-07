export * from './types';
export * from './dateUtils';
export { computeDemand, findHolidayForPod } from './demand';
export {
  validate,
  DEFAULT_MAX_CONSECUTIVE_DAYS,
  DEFAULT_WEEKLY_OFFS_PER_WEEK,
} from './validator';
export { generateRoster } from './scheduler';
export { suggestReplacements } from './replacements';

import { computeDemand } from './demand';
import { suggestReplacements } from './replacements';
import { generateRoster } from './scheduler';
import { validate } from './validator';
import type {
  DemandResult,
  GenerateRosterResult,
  ReplacementCandidate,
  Roster,
  RosterEntry,
  SchedulingWorld,
  ValidationIssue,
  ValidationResult,
  YearMonth,
} from './types';

export interface SchedulingEngine {
  computeDemand(month: YearMonth): DemandResult;
  validate(roster: Roster): ValidationResult;
  generateRoster(month: YearMonth, lockedEntries?: RosterEntry[]): GenerateRosterResult;
  suggestReplacements(roster: Roster, issue: ValidationIssue): ReplacementCandidate[];
}

export function createSchedulingEngine(world: SchedulingWorld): SchedulingEngine {
  return {
    computeDemand: (month) => computeDemand(month, world),
    validate: (roster) => validate(roster, world),
    generateRoster: (month, lockedEntries = []) => generateRoster(month, lockedEntries, world),
    suggestReplacements: (roster, issue) => suggestReplacements(roster, issue, world),
  };
}
