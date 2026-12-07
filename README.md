# Smart Roster Management System



## Setup
```
npm install
npm run dev      # local
npm test         # engine tests
npm run build
```
No environment variables are required (see `.env.example`). Data persists in browser localStorage; "Reset to sample data" restores the seed.

## Architecture
- `src/engine`: pure TypeScript scheduling engine with no UI imports: `computeDemand`, `generateRoster`, `validate`, `suggestReplacements`. Covered by Vitest tests.
- `src/data/seed.ts`: sample data for Dec 2026 (36 employees, 4 pods, 24 brands: 19 single-employee, 2 two-employee, 3 three-employee; 2 floaters).
- `src/ui`: React + Zustand views (Company, Pod, Brand, Process, Employee, Settings), cell editor, change panel, undo, CSV export.

## Assumptions
- One shift per day; weeks run Monday to Sunday.
- Default of 1 weekly off per week; max 6 consecutive working days.
- A process's operating calendar (365 / daily except holidays / Mon-Sat except holidays) is separate from an employee's roster.
- Floaters are employees with backup (non-primary) assignments.
- Holidays can be global or pod-specific.
- Approved leave and comp-offs are immovable; preferences are soft.

## Tell us how you think
1. **Modelling:** Pod, Employee, Brand, Process, Assignment (employee-to-process, primary/backup, allocation %), PublicHoliday, Absence, RosterEntry. Demand (what the client needs per process per day) is computed separately from the roster (what each person does).
2. **Generation and validation:** Compute demand, lock absences and holiday offs, assign weekly offs most-constrained-first (preferences as tie-breakers), assign work, run a repair pass (swaps), then run `validate`. The validator is independent of the generator, so manual edits are checked by the same rules.
3. **Single vs multi-employee brands:** A single-resource brand has zero redundancy: the employee's weekly off on an open day is a coverage gap unless a backup exists. Multi-employee brands have slack, so offs are staggered and swaps are possible.
4. **Sole employee unavailable:** The validator raises an `UNCOVERED_DEMAND` error naming the brand, process and date. `suggestReplacements` ranks candidates (same brand other process, same-pod backup, swappable off, anyone under the consecutive-day limit). If none exist, it says so and flags the gap for the manager.
5. **Conflicts and insufficient staffing:** Never silent. Errors are mandatory violations (coverage, absence conflicts, over-allocation, consecutive days). Warnings cover preferences and overstaffing. Unresolved issues are listed with explanations.
6. **Automation vs human control:** Automated: demand calculation, weekly-off assignment, validation, candidate ranking. Human: approving leave, applying fixes, final edits, publishing. Fixes are suggestions, not auto-applied, because trade-offs (who covers) are business decisions.
7. **Doubling the team:** Replace the heuristic with a CP-SAT solver (OR-Tools), move storage to Postgres with auth and roles, run generation server-side, and regenerate incrementally per pod.
8. **One more week:** An optimiser for fairness and minimal-change regeneration, an approval workflow for pod leads, change notifications, and a fuller Settings UI.

## Known limitations
Browser-local storage (single user); heuristic scheduler rather than a provably optimal solver; no shift-level modelling.
