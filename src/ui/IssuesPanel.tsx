import { useMemo } from 'react';
import type { ValidationIssue } from '../engine';
import { useRosterStore } from './store';

const SEVERITY_ORDER: Record<ValidationIssue['severity'], number> = {
  error: 0,
  warning: 1,
  info: 2,
};

export function IssuesPanel() {
  const validation = useRosterStore((s) => s.validation);
  const world = useRosterStore((s) => s.world);
  const jumpToCell = useRosterStore((s) => s.jumpToCell);

  const sortedIssues = useMemo(() => {
    return [...validation.issues].sort(
      (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity],
    );
  }, [validation.issues]);

  const handleIssueClick = (issue: ValidationIssue) => {
    const targetDate = issue.date ?? issue.weekStartDate;
    if (!targetDate) return;

    if (issue.employeeId) {
      jumpToCell(issue.employeeId, targetDate);
      return;
    }

    if (issue.processId) {
      const assigned = world.assignments.find((a) => a.processId === issue.processId);
      if (assigned) {
        jumpToCell(assigned.employeeId, targetDate);
      }
    }
  };

  return (
    <div className="panel">
      <div className="panel-header">
        <h2 className="panel-title">Issues ({sortedIssues.length})</h2>
        <div style={{ display: 'flex', gap: 6 }}>
          <span className="badge badge-error">{validation.errorCount} err</span>
          <span className="badge badge-warning">{validation.warningCount} warn</span>
          <span className="badge badge-info">{validation.infoCount} info</span>
        </div>
      </div>

      <div className="issues-list">
        {sortedIssues.length === 0 ? (
          <div style={{ padding: 14, fontSize: 13, color: '#166534' }}>
            No validation issues found.
          </div>
        ) : (
          sortedIssues.map((issue) => (
            <button
              key={issue.id}
              type="button"
              className={`issue-item sev-${issue.severity}`}
              onClick={() => handleIssueClick(issue)}
              title="Click to jump to cell"
            >
              <div className="issue-top">
                <span className="issue-code">{issue.code}</span>
                <span className={`badge badge-${issue.severity}`}>{issue.severity}</span>
              </div>
              <div className="issue-desc">{issue.explanation}</div>
              {issue.suggestedFixes[0] && (
                <div style={{ fontSize: 11, color: '#475569', marginTop: 4 }}>
                  Fix: {issue.suggestedFixes[0].description}
                </div>
              )}
            </button>
          ))
        )}
      </div>
    </div>
  );
}
