import type { DemandResult, Roster, RosterEntry, SchedulingWorld, ValidationIssue } from '../engine';

function escapeCsvCell(value: string | number | undefined): string {
  const str = value === undefined || value === null ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadCsv(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportCompanyRosterCsv(
  roster: Roster,
  demand: DemandResult,
  world: SchedulingWorld,
): void {
  const podById = new Map(world.pods.map((p) => [p.id, p.name]));
  const entryMap = new Map<string, RosterEntry>();
  for (const e of roster.entries) {
    entryMap.set(`${e.employeeId}::${e.date}`, e);
  }

  const header = ['EmployeeId', 'EmployeeName', 'Pod', ...demand.dates];
  const rows: string[] = [header.map(escapeCsvCell).join(',')];

  for (const emp of world.employees) {
    const cells: string[] = [
      emp.id,
      emp.name,
      podById.get(emp.podId) ?? emp.podId,
    ];
    for (const date of demand.dates) {
      const entry = entryMap.get(`${emp.id}::${date}`);
      if (!entry) {
        cells.push('');
      } else if (entry.status === 'WORK') {
        cells.push(entry.processId ? `WORK:${entry.processId}` : 'WORK');
      } else {
        cells.push(entry.status);
      }
    }
    rows.push(cells.map(escapeCsvCell).join(','));
  }

  downloadCsv(`roster-${roster.month}.csv`, rows.join('\n'));
}

export function exportIssuesCsv(
  month: string,
  issues: ValidationIssue[],
  world: SchedulingWorld,
): void {
  const empById = new Map(world.employees.map((e) => [e.id, e.name]));
  const procById = new Map(world.processes.map((p) => [p.id, p.name]));
  const brandById = new Map(world.brands.map((b) => [b.id, b.name]));

  const header = [
    'Severity',
    'Code',
    'Date',
    'WeekStart',
    'Employee',
    'Process',
    'Brand',
    'Explanation',
    'SuggestedFix',
  ];
  const rows: string[] = [header.map(escapeCsvCell).join(',')];

  for (const issue of issues) {
    rows.push(
      [
        issue.severity,
        issue.code,
        issue.date ?? '',
        issue.weekStartDate ?? '',
        issue.employeeId ? empById.get(issue.employeeId) ?? issue.employeeId : '',
        issue.processId ? procById.get(issue.processId) ?? issue.processId : '',
        issue.brandId ? brandById.get(issue.brandId) ?? issue.brandId : '',
        issue.explanation,
        issue.suggestedFixes[0]?.description ?? '',
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }

  downloadCsv(`roster-issues-${month}.csv`, rows.join('\n'));
}
