import { useMemo, useState } from 'react';
import { CompanyView } from './CompanyView';
import { useRosterStore } from './store';

export function PodView() {
  const world = useRosterStore((s) => s.world);
  const roster = useRosterStore((s) => s.roster);
  const demand = useRosterStore((s) => s.demand);

  const [selectedPodId, setSelectedPodId] = useState<string>(world.pods[0]?.id ?? '');

  const pod = useMemo(
    () => world.pods.find((p) => p.id === selectedPodId) ?? world.pods[0],
    [world.pods, selectedPodId],
  );

  const lead = useMemo(
    () =>
      pod?.leadEmployeeId
        ? world.employees.find((e) => e.id === pod.leadEmployeeId)
        : undefined,
    [world.employees, pod],
  );

  const podSummary = useMemo(() => {
    if (!pod) return { operatingSlots: 0, metSlots: 0, gapSlots: 0, coveragePct: 100 };

    const podBrandIds = new Set(
      world.brands.filter((b) => b.podId === pod.id).map((b) => b.id),
    );
    const podProcessIds = new Set(
      world.processes.filter((p) => podBrandIds.has(p.brandId)).map((p) => p.id),
    );

    const workCounts = new Map<string, number>();
    for (const e of roster.entries) {
      if (e.status === 'WORK' && e.processId && podProcessIds.has(e.processId)) {
        const key = `${e.date}::${e.processId}`;
        workCounts.set(key, (workCounts.get(key) ?? 0) + 1);
      }
    }

    let operatingSlots = 0;
    let metSlots = 0;
    let gapSlots = 0;

    for (const slot of demand.slots) {
      if (!podProcessIds.has(slot.processId) || !slot.isOperating) continue;
      operatingSlots += 1;
      const actual = workCounts.get(`${slot.date}::${slot.processId}`) ?? 0;
      if (actual >= slot.requiredHeadcount) metSlots += 1;
      else gapSlots += 1;
    }

    const coveragePct =
      operatingSlots === 0 ? 100 : Math.round((metSlots / operatingSlots) * 100);

    return { operatingSlots, metSlots, gapSlots, coveragePct };
  }, [pod, world.brands, world.processes, roster.entries, demand.slots]);

  if (!pod) {
    return <div className="panel placeholder-panel">No pods configured.</div>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="panel">
        <div className="panel-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h2 className="panel-title">Pod View</h2>
            <select
              aria-label="Select pod"
              className="month-input"
              value={pod.id}
              onChange={(e) => setSelectedPodId(e.target.value)}
            >
              {world.pods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            {lead && (
              <span className="badge badge-info">
                Pod Lead: {lead.name} ({lead.id})
              </span>
            )}
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="badge badge-ok">
              Coverage: {podSummary.coveragePct}% ({podSummary.metSlots}/{podSummary.operatingSlots})
            </span>
            {podSummary.gapSlots > 0 && (
              <span className="badge badge-error">{podSummary.gapSlots} gap slot(s)</span>
            )}
          </div>
        </div>
      </div>

      <CompanyView
        filterPodId={pod.id}
        highlightEmployeeId={pod.leadEmployeeId}
        hideSidebar
      />
    </div>
  );
}
