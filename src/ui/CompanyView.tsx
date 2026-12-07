import { useEffect, useMemo, useRef } from 'react';
import { getDayOfWeek, type DemandSlot, type RosterEntry } from '../engine';
import { CellEditor } from './CellEditor';
import { ChangePanel } from './ChangePanel';
import { IssuesPanel } from './IssuesPanel';
import { useRosterStore } from './store';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatCellLabel(entry: RosterEntry | undefined): string {
  if (!entry) return '—';
  if (entry.status === 'WORK') {
    return entry.processId ? entry.processId.replace(/^proc-/, 'P') : 'WORK';
  }
  if (entry.status === 'COMP_OFF') return 'COMP';
  if (entry.status === 'LEAVE') return 'LVE';
  return entry.status;
}

export interface CompanyViewProps {
  filterPodId?: string;
  highlightEmployeeId?: string;
  hideSidebar?: boolean;
}

export function CompanyView({
  filterPodId,
  highlightEmployeeId,
  hideSidebar = false,
}: CompanyViewProps = {}) {
  const world = useRosterStore((s) => s.world);
  const roster = useRosterStore((s) => s.roster);
  const demand = useRosterStore((s) => s.demand);
  const selectedCell = useRosterStore((s) => s.selectedCell);
  const highlightedCell = useRosterStore((s) => s.highlightedCell);
  const selectCell = useRosterStore((s) => s.selectCell);

  const cellRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  useEffect(() => {
    if (!highlightedCell) return;
    const key = `${highlightedCell.employeeId}::${highlightedCell.date}`;
    const el = cellRefs.current.get(key);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
    }
  }, [highlightedCell]);

  const entryMap = useMemo(() => {
    const map = new Map<string, RosterEntry>();
    for (const e of roster.entries) {
      map.set(`${e.employeeId}::${e.date}`, e);
    }
    return map;
  }, [roster.entries]);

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

  const slotMap = useMemo(() => {
    const map = new Map<string, DemandSlot>();
    for (const s of demand.slots) {
      map.set(`${s.date}::${s.processId}`, s);
    }
    return map;
  }, [demand.slots]);

  const podNameById = useMemo(
    () => new Map(world.pods.map((p) => [p.id, p.name])),
    [world.pods],
  );

  const visibleEmployees = useMemo(
    () =>
      filterPodId
        ? world.employees.filter((e) => e.podId === filterPodId)
        : world.employees,
    [world.employees, filterPodId],
  );

  const visibleProcesses = useMemo(() => {
    if (!filterPodId) return world.processes;
    const podBrandIds = new Set(
      world.brands.filter((b) => b.podId === filterPodId).map((b) => b.id),
    );
    return world.processes.filter((p) => podBrandIds.has(p.brandId));
  }, [world.processes, world.brands, filterPodId]);

  const dates = demand.dates;

  return (
    <div className={hideSidebar ? '' : 'company-layout'}>
      <div className="panel">
        <div className="panel-header">
          <h2 className="panel-title">
            {filterPodId ? 'Pod Roster' : 'Company Roster'} ({visibleEmployees.length}{' '}
            employees × {dates.length} days)
          </h2>
          <div className="legend">
            <span className="legend-item">
              <span className="legend-swatch status-WORK" /> WORK
            </span>
            <span className="legend-item">
              <span className="legend-swatch status-WO" /> WO
            </span>
            <span className="legend-item">
              <span className="legend-swatch status-PH" /> PH
            </span>
            <span className="legend-item">
              <span className="legend-swatch status-LEAVE" /> LEAVE
            </span>
            <span className="legend-item">
              <span className="legend-swatch status-COMP_OFF" /> COMP_OFF
            </span>
            <span className="legend-item">
              <span className="legend-swatch heat-green" /> Met
            </span>
            <span className="legend-item">
              <span className="legend-swatch heat-red" /> Gap
            </span>
            <span className="legend-item">
              <span className="legend-swatch heat-grey" /> Closed
            </span>
          </div>
        </div>

        <div className="grid-scroll">
          <table className="roster-table">
            <thead>
              <tr>
                <th className="sticky-col">Employee / Process</th>
                {dates.map((date) => {
                  const dow = getDayOfWeek(date);
                  const dayNum = date.slice(8);
                  return (
                    <th key={date} title={date}>
                      <div>{dayNum}</div>
                      <div style={{ fontSize: 9, color: '#64748b' }}>{DAY_NAMES[dow]}</div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {visibleEmployees.map((emp) => {
                const isLead = highlightEmployeeId === emp.id;
                return (
                <tr key={emp.id} style={isLead ? { background: '#eff6ff' } : undefined}>
                  <td
                    className="sticky-col"
                    style={isLead ? { background: '#eff6ff' } : undefined}
                  >
                    <div className="emp-name">
                      {emp.name}{' '}
                      {isLead && (
                        <span className="badge badge-info" style={{ fontSize: 9, padding: '1px 5px' }}>
                          Lead
                        </span>
                      )}
                    </div>
                    <div className="emp-meta">
                      {podNameById.get(emp.podId) ?? emp.podId} · {emp.id}
                    </div>
                  </td>
                  {dates.map((date) => {
                    const key = `${emp.id}::${date}`;
                    const entry = entryMap.get(key);
                    const status = entry?.status ?? 'IDLE';
                    const isSelected =
                      selectedCell?.employeeId === emp.id && selectedCell?.date === date;
                    const isHighlighted =
                      highlightedCell?.employeeId === emp.id &&
                      highlightedCell?.date === date;

                    return (
                      <td key={date}>
                        <button
                          type="button"
                          ref={(el) => {
                            if (el) cellRefs.current.set(key, el);
                            else cellRefs.current.delete(key);
                          }}
                          className={`roster-cell status-${status}${isSelected ? ' selected' : ''}${isHighlighted ? ' highlighted' : ''}`}
                          onClick={() => selectCell({ employeeId: emp.id, date })}
                          title={`${emp.name} | ${date} | ${status}${entry?.processId ? ` (${entry.processId})` : ''}${entry?.locked ? ' [Locked]' : ''}`}
                        >
                          {formatCellLabel(entry)}
                          {entry?.locked && <span className="lock-marker">🔒</span>}
                        </button>
                      </td>
                    );
                  })}
                </tr>
                );
              })}

              <tr className="section-divider">
                <td className="sticky-col" colSpan={dates.length + 1}>
                  Process Coverage Heatmap (Actual / Required)
                </td>
              </tr>

              {visibleProcesses.map((proc) => (
                <tr key={proc.id}>
                  <td className="sticky-col">
                    <div className="emp-name">{proc.name}</div>
                    <div className="emp-meta">
                      {proc.operatingCalendar.mode} · req {proc.requiredHeadcount}
                    </div>
                  </td>
                  {dates.map((date) => {
                    const slot = slotMap.get(`${date}::${proc.id}`);
                    const actual = workCountMap.get(`${date}::${proc.id}`) ?? 0;
                    const req = slot?.requiredHeadcount ?? 0;

                    let heatClass = 'heat-grey';
                    let label = '—';
                    if (slot?.isOperating) {
                      heatClass = actual >= req ? 'heat-green' : 'heat-red';
                      label = `${actual}/${req}`;
                    }

                    return (
                      <td key={date}>
                        <div
                          className={`heat-cell ${heatClass}`}
                          title={`${proc.name} | ${date} | ${slot?.isOperating ? `Actual ${actual} / Required ${req}` : `Closed (${slot?.closedReason ?? 'OFF'})`}`}
                        >
                          {label}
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

      {!hideSidebar && (
        <div className="sidebar-stack">
          <ChangePanel />
          <CellEditor />
          <IssuesPanel />
        </div>
      )}
    </div>
  );
}
