import { useMemo, useState } from 'react';
import { getDayOfWeek, type DemandSlot, type ISODate, type RosterEntry } from '../engine';
import { useRosterStore } from './store';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function BrandView() {
  const world = useRosterStore((s) => s.world);
  const roster = useRosterStore((s) => s.roster);
  const demand = useRosterStore((s) => s.demand);

  const [selectedBrandId, setSelectedBrandId] = useState<string>(
    world.brands[0]?.id ?? '',
  );

  const brand = useMemo(
    () => world.brands.find((b) => b.id === selectedBrandId) ?? world.brands[0],
    [world.brands, selectedBrandId],
  );

  const brandProcesses = useMemo(
    () => (brand ? world.processes.filter((p) => p.brandId === brand.id) : []),
    [world.processes, brand],
  );

  const brandProcessIds = useMemo(
    () => new Set(brandProcesses.map((p) => p.id)),
    [brandProcesses],
  );

  const brandAssignments = useMemo(
    () => world.assignments.filter((a) => brandProcessIds.has(a.processId)),
    [world.assignments, brandProcessIds],
  );

  const employeeById = useMemo(
    () => new Map(world.employees.map((e) => [e.id, e])),
    [world.employees],
  );

  const processById = useMemo(
    () => new Map(brandProcesses.map((p) => [p.id, p])),
    [brandProcesses],
  );

  const entryMap = useMemo(() => {
    const map = new Map<string, RosterEntry>();
    for (const e of roster.entries) {
      map.set(`${e.employeeId}::${e.date}`, e);
    }
    return map;
  }, [roster.entries]);

  const slotMap = useMemo(() => {
    const map = new Map<string, DemandSlot>();
    for (const s of demand.slots) {
      map.set(`${s.date}::${s.processId}`, s);
    }
    return map;
  }, [demand.slots]);

  const workCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of roster.entries) {
      if (e.status === 'WORK' && e.processId) {
        const key = `${e.date}::${e.processId}`;
        map.set(key, (map.get(key) ?? 0) + 1);
      }
    }
    return map;
  }, [roster.entries]);

  const explainGap = (date: ISODate, processId: string): string => {
    const assigned = brandAssignments.filter((a) => a.processId === processId);
    if (assigned.length === 0) return 'No employees assigned';

    const reasons: string[] = [];
    for (const asg of assigned) {
      const emp = employeeById.get(asg.employeeId);
      const entry = entryMap.get(`${asg.employeeId}::${date}`);
      const name = emp?.name ?? asg.employeeId;
      if (entry?.status === 'LEAVE') reasons.push(`${name} on leave`);
      else if (entry?.status === 'COMP_OFF') reasons.push(`${name} on comp off`);
      else if (entry?.status === 'WO') reasons.push(`${name} on weekly off`);
      else if (entry?.status === 'PH') reasons.push(`${name} on PH`);
      else if (entry?.status === 'WORK' && entry.processId !== processId) {
        reasons.push(`${name} working ${entry.processId}`);
      }
    }

    const hasBackup = assigned.some((a) => a.isPrimary === false);
    if (assigned.length === 1 && !hasBackup) {
      reasons.push('no backup assigned');
    }

    return reasons.length > 0 ? reasons.join('; ') : 'Insufficient available capacity';
  };

  const gapRows = useMemo(() => {
    const rows: Array<{
      date: ISODate;
      processName: string;
      actual: number;
      required: number;
      reason: string;
    }> = [];

    for (const proc of brandProcesses) {
      for (const date of demand.dates) {
        const slot = slotMap.get(`${date}::${proc.id}`);
        if (!slot?.isOperating) continue;
        const actual = workCountMap.get(`${date}::${proc.id}`) ?? 0;
        if (actual < slot.requiredHeadcount) {
          rows.push({
            date,
            processName: proc.name,
            actual,
            required: slot.requiredHeadcount,
            reason: explainGap(date, proc.id),
          });
        }
      }
    }
    return rows;
  }, [brandProcesses, demand.dates, slotMap, workCountMap, brandAssignments]);

  if (!brand) {
    return <div className="panel placeholder-panel">No brands configured.</div>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="panel">
        <div className="panel-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h2 className="panel-title">Brand View</h2>
            <select
              aria-label="Select brand"
              className="month-input"
              value={brand.id}
              onChange={(e) => setSelectedBrandId(e.target.value)}
            >
              {world.brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          <span className={`badge ${gapRows.length === 0 ? 'badge-ok' : 'badge-error'}`}>
            {gapRows.length === 0 ? 'All demand covered' : `${gapRows.length} gap day(s)`}
          </span>
        </div>

        <div style={{ padding: 14 }}>
          <h3 style={{ margin: '0 0 8px', fontSize: 13 }}>Assigned Employees &amp; Roles</h3>
          <table className="roster-table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left', padding: '6px 10px' }}>Employee</th>
                <th style={{ textAlign: 'left', padding: '6px 10px' }}>Process</th>
                <th style={{ textAlign: 'left', padding: '6px 10px' }}>Calendar</th>
                <th style={{ textAlign: 'left', padding: '6px 10px' }}>Role</th>
              </tr>
            </thead>
            <tbody>
              {brandAssignments.map((asg) => {
                const emp = employeeById.get(asg.employeeId);
                const proc = processById.get(asg.processId);
                return (
                  <tr key={asg.id}>
                    <td style={{ padding: '6px 10px', fontWeight: 600 }}>
                      {emp?.name ?? asg.employeeId}
                    </td>
                    <td style={{ padding: '6px 10px' }}>{proc?.name ?? asg.processId}</td>
                    <td style={{ padding: '6px 10px' }}>
                      {proc?.operatingCalendar.mode ?? '—'}
                    </td>
                    <td style={{ padding: '6px 10px' }}>
                      <span
                        className={`badge ${asg.isPrimary === false ? 'badge-info' : 'badge-ok'}`}
                      >
                        {asg.isPrimary === false ? 'Backup' : 'Primary'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <h2 className="panel-title">Daily Coverage (Required vs Actual)</h2>
        </div>
        <div className="grid-scroll">
          <table className="roster-table">
            <thead>
              <tr>
                <th className="sticky-col">Process</th>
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
              {brandProcesses.map((proc) => (
                <tr key={proc.id}>
                  <td className="sticky-col">
                    <div className="emp-name">{proc.name}</div>
                    <div className="emp-meta">
                      {proc.operatingCalendar.mode} · req {proc.requiredHeadcount}
                    </div>
                  </td>
                  {demand.dates.map((date) => {
                    const slot = slotMap.get(`${date}::${proc.id}`);
                    const actual = workCountMap.get(`${date}::${proc.id}`) ?? 0;
                    const req = slot?.requiredHeadcount ?? 0;
                    const isGap = Boolean(slot?.isOperating && actual < req);
                    const reason = isGap ? explainGap(date, proc.id) : '';
                    const heatClass = !slot?.isOperating
                      ? 'heat-grey'
                      : isGap
                        ? 'heat-red'
                        : 'heat-green';

                    return (
                      <td key={date}>
                        <div
                          className={`heat-cell ${heatClass}`}
                          style={{ height: isGap ? 36 : 28, flexDirection: 'column' }}
                          title={
                            isGap
                              ? `Gap on ${date}: ${reason}`
                              : slot?.isOperating
                                ? `Met (${actual}/${req})`
                                : `Closed (${slot?.closedReason ?? 'OFF'})`
                          }
                        >
                          <span>{slot?.isOperating ? `${actual}/${req}` : '—'}</span>
                          {isGap && (
                            <span style={{ fontSize: 8, fontWeight: 500, lineHeight: 1 }}>
                              GAP
                            </span>
                          )}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {gapRows.length > 0 && (
        <div className="panel">
          <div className="panel-header">
            <h2 className="panel-title">Gap Breakdown ({gapRows.length})</h2>
          </div>
          <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {gapRows.map((g) => (
              <div
                key={`${g.processName}-${g.date}`}
                style={{
                  fontSize: 12,
                  padding: '6px 10px',
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  borderRadius: 6,
                  color: '#991b1b',
                }}
              >
                <strong>{g.date}</strong> · {g.processName} ({g.actual}/{g.required}):{' '}
                <span>{g.reason}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
