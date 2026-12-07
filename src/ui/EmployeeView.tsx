import { useMemo, useState } from 'react';
import { getDayOfWeek, type ISODate, type RosterEntry } from '../engine';
import { useRosterStore } from './store';

const WEEKDAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function EmployeeView() {
  const world = useRosterStore((s) => s.world);
  const roster = useRosterStore((s) => s.roster);
  const demand = useRosterStore((s) => s.demand);
  const validation = useRosterStore((s) => s.validation);
  const jumpToCell = useRosterStore((s) => s.jumpToCell);

  const [selectedEmpId, setSelectedEmpId] = useState<string>(
    world.employees[0]?.id ?? '',
  );

  const employee = useMemo(
    () =>
      world.employees.find((e) => e.id === selectedEmpId) ?? world.employees[0],
    [world.employees, selectedEmpId],
  );

  const processById = useMemo(
    () => new Map(world.processes.map((p) => [p.id, p])),
    [world.processes],
  );
  const brandById = useMemo(
    () => new Map(world.brands.map((b) => [b.id, b])),
    [world.brands],
  );

  const empEntriesByDate = useMemo(() => {
    const map = new Map<ISODate, RosterEntry>();
    if (!employee) return map;
    for (const e of roster.entries) {
      if (e.employeeId === employee.id) {
        map.set(e.date, e);
      }
    }
    return map;
  }, [roster.entries, employee]);

  const stats = useMemo(() => {
    let workDays = 0;
    let weeklyOffs = 0;
    let phDays = 0;
    let leaveDays = 0;
    let compOffDays = 0;
    let longestStreak = 0;
    let currentStreak = 0;

    for (const date of demand.dates) {
      const entry = empEntriesByDate.get(date);
      const status = entry?.status ?? 'IDLE';
      if (status === 'WORK') {
        workDays += 1;
        currentStreak += 1;
        if (currentStreak > longestStreak) longestStreak = currentStreak;
      } else {
        currentStreak = 0;
        if (status === 'WO') weeklyOffs += 1;
        else if (status === 'PH') phDays += 1;
        else if (status === 'LEAVE') leaveDays += 1;
        else if (status === 'COMP_OFF') compOffDays += 1;
      }
    }

    return {
      workDays,
      weeklyOffs,
      phDays,
      leaveDays,
      compOffDays,
      longestStreak,
    };
  }, [demand.dates, empEntriesByDate]);

  const empAssignments = useMemo(
    () =>
      employee
        ? world.assignments.filter((a) => a.employeeId === employee.id)
        : [],
    [world.assignments, employee],
  );

  const empIssues = useMemo(
    () =>
      employee
        ? validation.issues.filter((i) => i.employeeId === employee.id)
        : [],
    [validation.issues, employee],
  );

  // Build Monday-first calendar cells with leading blanks
  const calendarCells = useMemo(() => {
    if (demand.dates.length === 0) return [];
    const firstDow = getDayOfWeek(demand.dates[0]); // 0=Sun..6=Sat
    const leadingBlanks = (firstDow + 6) % 7; // Mon=0..Sun=6
    const cells: Array<{ date: ISODate | null; entry?: RosterEntry }> = [];
    for (let i = 0; i < leadingBlanks; i++) {
      cells.push({ date: null });
    }
    for (const date of demand.dates) {
      cells.push({ date, entry: empEntriesByDate.get(date) });
    }
    return cells;
  }, [demand.dates, empEntriesByDate]);

  if (!employee) {
    return <div className="panel placeholder-panel">No employees configured.</div>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="panel">
        <div className="panel-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h2 className="panel-title">Employee View</h2>
            <select
              aria-label="Select employee"
              className="month-input"
              value={employee.id}
              onChange={(e) => setSelectedEmpId(e.target.value)}
            >
              {world.employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name} ({emp.id})
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <span className="badge badge-info">Work: {stats.workDays}d</span>
            <span className="badge badge-ok">WO: {stats.weeklyOffs}d</span>
            {stats.phDays > 0 && <span className="badge badge-info">PH: {stats.phDays}d</span>}
            {stats.leaveDays > 0 && (
              <span className="badge badge-warning">Leave: {stats.leaveDays}d</span>
            )}
            {stats.compOffDays > 0 && (
              <span className="badge badge-warning">Comp-Off: {stats.compOffDays}d</span>
            )}
            <span
              className={`badge ${stats.longestStreak > (employee.maxConsecutiveWorkingDays ?? 6) ? 'badge-error' : 'badge-ok'}`}
            >
              Longest streak: {stats.longestStreak}d
            </span>
          </div>
        </div>

        <div style={{ padding: 14, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          <div>
            <h3 style={{ margin: '0 0 8px', fontSize: 13 }}>
              Assignments ({empAssignments.length})
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {empAssignments.map((a) => {
                const proc = processById.get(a.processId);
                const brand = proc ? brandById.get(proc.brandId) : undefined;
                return (
                  <div
                    key={a.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '6px 10px',
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      borderRadius: 6,
                      fontSize: 12,
                    }}
                  >
                    <span>
                      <strong>{brand?.name ?? '—'}</strong> · {proc?.name ?? a.processId}
                    </span>
                    <span
                      className={`badge ${a.isPrimary === false ? 'badge-info' : 'badge-ok'}`}
                    >
                      {a.isPrimary === false ? 'Backup' : 'Primary'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <h3 style={{ margin: '0 0 8px', fontSize: 13 }}>
              Issues Involving {employee.name} ({empIssues.length})
            </h3>
            {empIssues.length === 0 ? (
              <div style={{ fontSize: 12, color: '#166534' }}>
                No issues involving this employee.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {empIssues.map((issue) => (
                  <button
                    key={issue.id}
                    type="button"
                    className={`issue-item sev-${issue.severity}`}
                    style={{ border: '1px solid #e2e8f0', borderRadius: 6 }}
                    onClick={() => {
                      const targetDate = issue.date ?? issue.weekStartDate;
                      if (targetDate) jumpToCell(employee.id, targetDate);
                    }}
                  >
                    <div className="issue-top">
                      <span className="issue-code">{issue.code}</span>
                      <span className={`badge badge-${issue.severity}`}>{issue.severity}</span>
                    </div>
                    <div className="issue-desc">{issue.explanation}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <h2 className="panel-title">Monthly Calendar ({roster.month})</h2>
        </div>
        <div style={{ padding: 14 }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
              gap: 6,
            }}
          >
            {WEEKDAY_HEADERS.map((day) => (
              <div
                key={day}
                style={{
                  textAlign: 'center',
                  fontSize: 11,
                  fontWeight: 700,
                  color: '#475569',
                  paddingBottom: 4,
                }}
              >
                {day}
              </div>
            ))}

            {calendarCells.map((cell, idx) => {
              if (!cell.date) {
                return <div key={`blank-${idx}`} />;
              }
              const status = cell.entry?.status ?? 'IDLE';
              const proc = cell.entry?.processId
                ? processById.get(cell.entry.processId)
                : undefined;

              return (
                <button
                  key={cell.date}
                  type="button"
                  onClick={() => jumpToCell(employee.id, cell.date!)}
                  className={`status-${status}`}
                  style={{
                    border: '1px solid #cbd5e1',
                    borderRadius: 6,
                    padding: '8px 6px',
                    textAlign: 'left',
                    cursor: 'pointer',
                    minHeight: 62,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 11,
                      fontWeight: 700,
                    }}
                  >
                    <span>{cell.date.slice(8)}</span>
                    {cell.entry?.locked && <span>🔒</span>}
                  </div>
                  <div style={{ fontSize: 11, fontWeight: 700 }}>{status}</div>
                  {proc && (
                    <div
                      style={{
                        fontSize: 10,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {proc.name}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
