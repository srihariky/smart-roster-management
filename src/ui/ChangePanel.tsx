import { useEffect, useState, type FormEvent } from 'react';
import type { ReplacementTier } from '../engine';
import { useRosterStore } from './store';

const TIER_LABELS: Record<ReplacementTier, string> = {
  SAME_BRAND_OTHER_PROCESS: 'Tier 1: Same Brand (Other Process)',
  SAME_POD_BACKUP: 'Tier 2: Same Pod Backup',
  SWAPPABLE_WEEKLY_OFF: 'Tier 3: Swappable Weekly Off',
  UNDER_CONSECUTIVE_LIMIT: 'Tier 4: Under Consecutive Limit',
};

export function ChangePanel() {
  const world = useRosterStore((s) => s.world);
  const month = useRosterStore((s) => s.month);
  const changeFlowResult = useRosterStore((s) => s.changeFlowResult);
  const applyAbsenceChange = useRosterStore((s) => s.applyAbsenceChange);
  const applyReplacementFix = useRosterStore((s) => s.applyReplacementFix);
  const regenerateAffectedDays = useRosterStore((s) => s.regenerateAffectedDays);
  const clearChangeFlowResult = useRosterStore((s) => s.clearChangeFlowResult);

  const [employeeId, setEmployeeId] = useState<string>(world.employees[0]?.id ?? '');
  const [startDate, setStartDate] = useState<string>(`${month}-10`);
  const [endDate, setEndDate] = useState<string>(`${month}-10`);
  const [entryType, setEntryType] = useState<'LEAVE' | 'COMP_OFF'>('LEAVE');

  useEffect(() => {
    setStartDate(`${month}-10`);
    setEndDate(`${month}-10`);
  }, [month]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!employeeId || !startDate || !endDate) return;
    const normalizedEnd = endDate < startDate ? startDate : endDate;
    applyAbsenceChange({
      employeeId,
      startDate,
      endDate: normalizedEnd,
      entryType,
    });
  };

  return (
    <div className="panel">
      <div className="panel-header">
        <h2 className="panel-title">Change Panel (Add Leave / Comp-Off)</h2>
        {changeFlowResult && (
          <button
            type="button"
            className="btn"
            style={{ padding: '2px 8px', fontSize: 11 }}
            onClick={clearChangeFlowResult}
          >
            Clear
          </button>
        )}
      </div>

      <form className="editor-form" onSubmit={handleSubmit}>
        <div className="editor-field">
          <label htmlFor="change-emp">Employee</label>
          <select
            id="change-emp"
            value={employeeId}
            onChange={(e) => setEmployeeId(e.target.value)}
          >
            {world.employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.name} ({emp.id})
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <div className="editor-field">
            <label htmlFor="change-start">Start date</label>
            <input
              id="change-start"
              type="date"
              className="month-input"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
          <div className="editor-field">
            <label htmlFor="change-end">End date</label>
            <input
              id="change-end"
              type="date"
              className="month-input"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
        </div>

        <div className="editor-field">
          <label htmlFor="change-type">Type</label>
          <select
            id="change-type"
            value={entryType}
            onChange={(e) => setEntryType(e.target.value as 'LEAVE' | 'COMP_OFF')}
          >
            <option value="LEAVE">LEAVE</option>
            <option value="COMP_OFF">COMP_OFF</option>
          </select>
        </div>

        <button type="submit" className="btn btn-primary">
          Apply {entryType} &amp; Re-validate
        </button>
      </form>

      {changeFlowResult && (
        <div className="diff-box" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '6px 8px',
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: 6,
            }}
          >
            <span style={{ fontWeight: 700 }}>Error Count</span>
            <span>
              <span className="badge badge-info">{changeFlowResult.beforeErrorCount} before</span>
              {' → '}
              <span
                className={`badge ${changeFlowResult.afterErrorCount > changeFlowResult.beforeErrorCount ? 'badge-error' : 'badge-ok'}`}
              >
                {changeFlowResult.afterErrorCount} after
              </span>
            </span>
          </div>

          <button
            type="button"
            className="btn"
            onClick={() =>
              regenerateAffectedDays(
                changeFlowResult.startDate,
                changeFlowResult.endDate,
              )
            }
          >
            Regenerate affected days only ({changeFlowResult.startDate}..{changeFlowResult.endDate})
          </button>

          <div>
            <strong style={{ fontSize: 11 }}>
              New Issues ({changeFlowResult.newIssues.length})
            </strong>
            {changeFlowResult.newIssues.length === 0 ? (
              <div style={{ color: '#166534', marginTop: 2 }}>
                No new issues introduced.
              </div>
            ) : (
              changeFlowResult.newIssues.map((issue) => (
                <div key={issue.id} className="diff-added">
                  + [{issue.severity.toUpperCase()}] {issue.code}: {issue.explanation}
                </div>
              ))
            )}
          </div>

          {changeFlowResult.gapSuggestions.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <strong style={{ fontSize: 11 }}>
                Replacement Suggestions ({changeFlowResult.gapSuggestions.length} gap
                {changeFlowResult.gapSuggestions.length === 1 ? '' : 's'})
              </strong>

              {changeFlowResult.gapSuggestions.map(({ issue, candidates }) => (
                <div
                  key={issue.id}
                  style={{
                    background: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: 6,
                    padding: 8,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div style={{ fontWeight: 600, color: '#991b1b', fontSize: 11 }}>
                    {issue.date} · {issue.processId}
                  </div>

                  {candidates.length === 0 ? (
                    <div style={{ fontSize: 11, color: '#64748b' }}>
                      No replacement candidates available under current constraints.
                    </div>
                  ) : (
                    candidates.slice(0, 5).map((cand) => (
                      <div
                        key={`${issue.id}-${cand.employeeId}`}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 6,
                          paddingTop: 4,
                          borderTop: '1px solid #f1f5f9',
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, fontSize: 11 }}>
                            #{cand.rank} {cand.employeeName}
                          </div>
                          <div style={{ fontSize: 10, color: '#2563eb' }}>
                            {TIER_LABELS[cand.tier]}
                          </div>
                          <div style={{ fontSize: 10, color: '#64748b' }}>
                            {cand.reason}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-primary"
                          style={{ padding: '4px 8px', fontSize: 11, flexShrink: 0 }}
                          onClick={() => applyReplacementFix(issue, cand)}
                        >
                          Apply fix
                        </button>
                      </div>
                    ))
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
