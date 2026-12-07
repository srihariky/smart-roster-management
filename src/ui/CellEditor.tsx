import { useEffect, useState } from 'react';
import type { RosterEntryStatus } from '../engine';
import { useRosterStore } from './store';

const STATUS_OPTIONS: RosterEntryStatus[] = [
  'WORK',
  'WO',
  'PH',
  'LEAVE',
  'COMP_OFF',
  'IDLE',
];

export function CellEditor() {
  const selectedCell = useRosterStore((s) => s.selectedCell);
  const selectCell = useRosterStore((s) => s.selectCell);
  const roster = useRosterStore((s) => s.roster);
  const world = useRosterStore((s) => s.world);
  const updateCell = useRosterStore((s) => s.updateCell);
  const lastEditDiff = useRosterStore((s) => s.lastEditDiff);
  const clearEditDiff = useRosterStore((s) => s.clearEditDiff);

  const entry = selectedCell
    ? roster.entries.find(
        (e) => e.employeeId === selectedCell.employeeId && e.date === selectedCell.date,
      )
    : undefined;

  const employee = selectedCell
    ? world.employees.find((e) => e.id === selectedCell.employeeId)
    : undefined;

  const employeeAssignments = selectedCell
    ? world.assignments.filter((a) => a.employeeId === selectedCell.employeeId)
    : [];

  const [status, setStatus] = useState<RosterEntryStatus>(entry?.status ?? 'IDLE');
  const [processId, setProcessId] = useState<string>(
    entry?.processId ?? employeeAssignments[0]?.processId ?? world.processes[0]?.id ?? '',
  );
  const [locked, setLocked] = useState<boolean>(entry?.locked ?? true);

  useEffect(() => {
    if (!selectedCell) return;
    setStatus(entry?.status ?? 'IDLE');
    setProcessId(
      entry?.processId ?? employeeAssignments[0]?.processId ?? world.processes[0]?.id ?? '',
    );
    setLocked(entry?.locked ?? true);
  }, [selectedCell?.employeeId, selectedCell?.date, entry?.status, entry?.processId, entry?.locked]);

  if (!selectedCell && !lastEditDiff) {
    return (
      <div className="panel">
        <div className="panel-header">
          <h2 className="panel-title">Cell Editor</h2>
        </div>
        <div style={{ padding: 12, fontSize: 12, color: '#64748b' }}>
          Click any cell in the roster grid to edit its status, lock it, and see live validation diffs.
        </div>
      </div>
    );
  }

  const handleApply = () => {
    if (!selectedCell) return;
    updateCell(selectedCell.employeeId, selectedCell.date, {
      status,
      processId: status === 'WORK' ? processId : undefined,
      locked,
    });
  };

  return (
    <div className="panel">
      <div className="panel-header">
        <h2 className="panel-title">
          {selectedCell
            ? `Edit: ${employee?.name ?? selectedCell.employeeId} (${selectedCell.date})`
            : 'Last Edit Diff'}
        </h2>
        {selectedCell && (
          <button
            type="button"
            className="btn"
            style={{ padding: '2px 8px', fontSize: 11 }}
            onClick={() => selectCell(null)}
          >
            Close
          </button>
        )}
      </div>

      {selectedCell && (
        <div className="editor-form">
          <div className="editor-field">
            <label htmlFor="cell-status">Status</label>
            <select
              id="cell-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as RosterEntryStatus)}
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          {status === 'WORK' && (
            <div className="editor-field">
              <label htmlFor="cell-process">Process</label>
              <select
                id="cell-process"
                value={processId}
                onChange={(e) => setProcessId(e.target.value)}
              >
                {world.processes.map((proc) => (
                  <option key={proc.id} value={proc.id}>
                    {proc.name} ({proc.id})
                  </option>
                ))}
              </select>
            </div>
          )}

          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
            <input
              type="checkbox"
              checked={locked}
              onChange={(e) => setLocked(e.target.checked)}
            />
            Lock cell (preserve during regeneration)
          </label>

          <button type="button" className="btn btn-primary" onClick={handleApply}>
            Apply &amp; Validate
          </button>
        </div>
      )}

      {lastEditDiff && (
        <div className="diff-box">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>Validation Diff</strong>
            <button
              type="button"
              onClick={clearEditDiff}
              style={{
                border: 'none',
                background: 'transparent',
                color: '#64748b',
                cursor: 'pointer',
                fontSize: 11,
              }}
            >
              Dismiss
            </button>
          </div>
          <div style={{ color: '#475569', marginTop: 2 }}>{lastEditDiff.summary}</div>

          {lastEditDiff.added.length === 0 && lastEditDiff.resolved.length === 0 ? (
            <div style={{ color: '#64748b', marginTop: 4 }}>No change in validation issues.</div>
          ) : (
            <>
              {lastEditDiff.added.map((issue) => (
                <div key={`add-${issue.id}`} className="diff-added">
                  + [{issue.severity.toUpperCase()}] {issue.code}: {issue.explanation}
                </div>
              ))}
              {lastEditDiff.resolved.map((issue) => (
                <div key={`res-${issue.id}`} className="diff-resolved">
                  − Resolved {issue.code}: {issue.explanation}
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
