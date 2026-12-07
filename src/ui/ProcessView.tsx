import { useMemo, useState } from 'react';
import { getDayOfWeek, type DemandSlot } from '../engine';
import { useRosterStore } from './store';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function ProcessView() {
  const world = useRosterStore((s) => s.world);
  const roster = useRosterStore((s) => s.roster);
  const demand = useRosterStore((s) => s.demand);

  const [selectedProcessId, setSelectedProcessId] = useState<string>(
    world.processes[0]?.id ?? '',
  );

  const brandById = useMemo(
    () => new Map(world.brands.map((b) => [b.id, b])),
    [world.brands],
  );
  const employeeById = useMemo(
    () => new Map(world.employees.map((e) => [e.id, e])),
    [world.employees],
  );

  const process = useMemo(
    () =>
      world.processes.find((p) => p.id === selectedProcessId) ?? world.processes[0],
    [world.processes, selectedProcessId],
  );

  const assignments = useMemo(
    () =>
      process
        ? world.assignments.filter((a) => a.processId === process.id)
        : [],
    [world.assignments, process],
  );

  const slotMap = useMemo(() => {
    const map = new Map<string, DemandSlot>();
    if (!process) return map;
    for (const s of demand.slots) {
      if (s.processId === process.id) {
        map.set(s.date, s);
      }
    }
    return map;
  }, [demand.slots, process]);

  const workCountByDate = useMemo(() => {
    const map = new Map<string, number>();
    if (!process) return map;
    for (const e of roster.entries) {
      if (e.status === 'WORK' && e.processId === process.id) {
        map.set(e.date, (map.get(e.date) ?? 0) + 1);
      }
    }
    return map;
  }, [roster.entries, process]);

  if (!process) {
    return <div className="panel placeholder-panel">No processes configured.</div>;
  }

  const brand = brandById.get(process.brandId);
  const summary = demand.summaryByProcess[process.id];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="panel">
        <div className="panel-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h2 className="panel-title">Process View</h2>
            <select
              aria-label="Select process"
              className="month-input"
              value={process.id}
              onChange={(e) => setSelectedProcessId(e.target.value)}
            >
              {world.processes.map((p) => (
                <option key={p.id} value={p.id}>
                  {brandById.get(p.brandId)?.name ?? p.brandId} — {p.name}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <span className="badge badge-info">
              Mode: {process.operatingCalendar.mode}
            </span>
            <span className="badge badge-ok">
              Req Headcount: {process.requiredHeadcount}/day
            </span>
            {summary && (
              <span className="badge badge-warning">
                {summary.operatingDays} operating days ({summary.totalRequiredPersonDays} person-days)
              </span>
            )}
          </div>
        </div>

        <div style={{ padding: 14, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          <div>
            <h3 style={{ margin: '0 0 8px', fontSize: 13 }}>Operating Calendar</h3>
            <div style={{ fontSize: 12, color: '#334155', display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div>
                <strong>Brand:</strong> {brand?.name ?? process.brandId}
              </div>
              <div>
                <strong>Operating Days:</strong>{' '}
                {process.operatingCalendar.operatingDays.map((d) => DAY_NAMES[d]).join(', ')}
              </div>
              <div>
                <strong>Public Holidays:</strong>{' '}
                {process.operatingCalendar.operatesOnPublicHolidays
                  ? 'Operates on Public Holidays'
                  : 'Closed on Public Holidays'}
              </div>
            </div>
          </div>

          <div>
            <h3 style={{ margin: '0 0 8px', fontSize: 13 }}>
              Assigned Employees ({assignments.length})
            </h3>
            {assignments.length === 0 ? (
              <div style={{ fontSize: 12, color: '#991b1b' }}>No employees assigned.</div>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {assignments.map((a) => {
                  const emp = employeeById.get(a.employeeId);
                  return (
                    <span
                      key={a.id}
                      className={`badge ${a.isPrimary === false ? 'badge-info' : 'badge-ok'}`}
                    >
                      {emp?.name ?? a.employeeId} ({a.isPrimary === false ? 'Backup' : 'Primary'})
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <h2 className="panel-title">Required vs Actual Coverage</h2>
        </div>
        <div className="grid-scroll">
          <table className="roster-table">
            <thead>
              <tr>
                <th className="sticky-col">Metric</th>
                {demand.dates.map((date) => (
                  <th key={date}>
                    <div>{date.slice(8)}</div>
                    <div style={{ fontSize: 9, color: '#64748b' }}>
                      {DAY_NAMES[getDayOfWeek(date)]}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="sticky-col">
                  <div className="emp-name">Actual / Required</div>
                  <div className="emp-meta">{process.name}</div>
                </td>
                {demand.dates.map((date) => {
                  const slot = slotMap.get(date);
                  const actual = workCountByDate.get(date) ?? 0;
                  const req = slot?.requiredHeadcount ?? 0;
                  const heatClass = !slot?.isOperating
                    ? 'heat-grey'
                    : actual >= req
                      ? 'heat-green'
                      : 'heat-red';
                  return (
                    <td key={date}>
                      <div
                        className={`heat-cell ${heatClass}`}
                        title={`${date}: ${slot?.isOperating ? `${actual}/${req}` : `Closed (${slot?.closedReason})`}`}
                      >
                        {slot?.isOperating ? `${actual}/${req}` : '—'}
                      </div>
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
