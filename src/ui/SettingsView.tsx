import { useState, type FormEvent } from 'react';
import { useRosterStore } from './store';

export function SettingsView() {
  const world = useRosterStore((s) => s.world);
  const month = useRosterStore((s) => s.month);
  const addEmployee = useRosterStore((s) => s.addEmployee);
  const updateEmployee = useRosterStore((s) => s.updateEmployee);
  const removeEmployee = useRosterStore((s) => s.removeEmployee);
  const addAssignment = useRosterStore((s) => s.addAssignment);
  const removeAssignment = useRosterStore((s) => s.removeAssignment);
  const addHoliday = useRosterStore((s) => s.addHoliday);
  const removeHoliday = useRosterStore((s) => s.removeHoliday);

  // 1. Employees form & inline edit state
  const [newEmpName, setNewEmpName] = useState('');
  const [newEmpPodId, setNewEmpPodId] = useState(world.pods[0]?.id ?? '');
  const [editingEmpId, setEditingEmpId] = useState<string | null>(null);
  const [editEmpName, setEditEmpName] = useState('');
  const [editEmpPodId, setEditEmpPodId] = useState('');

  // 2. Assignments form state
  const [asgEmpId, setAsgEmpId] = useState(world.employees[0]?.id ?? '');
  const [asgProcId, setAsgProcId] = useState(world.processes[0]?.id ?? '');
  const [asgIsPrimary, setAsgIsPrimary] = useState(true);
  const [asgAllocation, setAsgAllocation] = useState(100);

  // 3. Holidays form state
  const [holDate, setHolDate] = useState(`${month}-01`);
  const [holName, setHolName] = useState('');
  const [holPodId, setHolPodId] = useState('');

  const empById = new Map(world.employees.map((e) => [e.id, e]));
  const procById = new Map(world.processes.map((p) => [p.id, p]));
  const podById = new Map(world.pods.map((p) => [p.id, p]));

  const handleAddEmployee = (e: FormEvent) => {
    e.preventDefault();
    if (!newEmpName.trim() || !newEmpPodId) return;
    addEmployee({ name: newEmpName, podId: newEmpPodId });
    setNewEmpName('');
  };

  const handleStartEditEmp = (empId: string, name: string, podId: string) => {
    setEditingEmpId(empId);
    setEditEmpName(name);
    setEditEmpPodId(podId);
  };

  const handleSaveEditEmp = (empId: string) => {
    if (!editEmpName.trim() || !editEmpPodId) return;
    updateEmployee(empId, { name: editEmpName, podId: editEmpPodId });
    setEditingEmpId(null);
  };

  const handleAddAssignment = (e: FormEvent) => {
    e.preventDefault();
    if (!asgEmpId || !asgProcId) return;
    addAssignment({
      employeeId: asgEmpId,
      processId: asgProcId,
      isPrimary: asgIsPrimary,
      allocationPercent: Math.max(1, Math.min(100, Number(asgAllocation) || 100)),
    });
  };

  const handleAddHoliday = (e: FormEvent) => {
    e.preventDefault();
    if (!holDate || !holName.trim()) return;
    addHoliday({
      date: holDate,
      name: holName,
      podId: holPodId || undefined,
    });
    setHolName('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* 1. Employees */}
      <div className="panel">
        <div className="panel-header">
          <h2 className="panel-title">1. Employees ({world.employees.length})</h2>
        </div>
        <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <form
            onSubmit={handleAddEmployee}
            style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}
          >
            <input
              type="text"
              className="month-input"
              placeholder="Employee name"
              aria-label="New employee name"
              value={newEmpName}
              onChange={(e) => setNewEmpName(e.target.value)}
            />
            <select
              className="month-input"
              aria-label="New employee pod"
              value={newEmpPodId}
              onChange={(e) => setNewEmpPodId(e.target.value)}
            >
              {world.pods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <button type="submit" className="btn btn-primary">
              Add Employee
            </button>
          </form>

          <div style={{ maxHeight: 260, overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: 6 }}>
            <table className="roster-table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left', padding: '6px 10px' }}>Name</th>
                  <th style={{ textAlign: 'left', padding: '6px 10px' }}>Pod</th>
                  <th style={{ textAlign: 'right', padding: '6px 10px' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {world.employees.map((emp) => {
                  const isEditing = editingEmpId === emp.id;
                  return (
                    <tr key={emp.id}>
                      <td style={{ padding: '6px 10px' }}>
                        {isEditing ? (
                          <input
                            type="text"
                            className="month-input"
                            value={editEmpName}
                            onChange={(e) => setEditEmpName(e.target.value)}
                          />
                        ) : (
                          <strong>{emp.name}</strong>
                        )}
                      </td>
                      <td style={{ padding: '6px 10px' }}>
                        {isEditing ? (
                          <select
                            className="month-input"
                            value={editEmpPodId}
                            onChange={(e) => setEditEmpPodId(e.target.value)}
                          >
                            {world.pods.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          podById.get(emp.podId)?.name ?? emp.podId
                        )}
                      </td>
                      <td style={{ padding: '6px 10px', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          {isEditing ? (
                            <>
                              <button
                                type="button"
                                className="btn btn-primary"
                                style={{ padding: '3px 8px', fontSize: 11 }}
                                onClick={() => handleSaveEditEmp(emp.id)}
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                className="btn"
                                style={{ padding: '3px 8px', fontSize: 11 }}
                                onClick={() => setEditingEmpId(null)}
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              className="btn"
                              style={{ padding: '3px 8px', fontSize: 11 }}
                              onClick={() => handleStartEditEmp(emp.id, emp.name, emp.podId)}
                            >
                              Edit
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-danger-outline"
                            style={{ padding: '3px 8px', fontSize: 11 }}
                            onClick={() => removeEmployee(emp.id)}
                          >
                            Remove
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* 2. Assignments */}
      <div className="panel">
        <div className="panel-header">
          <h2 className="panel-title">2. Assignments ({world.assignments.length})</h2>
        </div>
        <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <form
            onSubmit={handleAddAssignment}
            style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}
          >
            <select
              className="month-input"
              aria-label="Assignment employee"
              value={asgEmpId}
              onChange={(e) => setAsgEmpId(e.target.value)}
            >
              {world.employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name}
                </option>
              ))}
            </select>
            <select
              className="month-input"
              aria-label="Assignment process"
              value={asgProcId}
              onChange={(e) => setAsgProcId(e.target.value)}
            >
              {world.processes.map((proc) => (
                <option key={proc.id} value={proc.id}>
                  {proc.name} ({proc.id})
                </option>
              ))}
            </select>
            <select
              className="month-input"
              aria-label="Assignment role"
              value={asgIsPrimary ? 'primary' : 'backup'}
              onChange={(e) => setAsgIsPrimary(e.target.value === 'primary')}
            >
              <option value="primary">Primary</option>
              <option value="backup">Backup</option>
            </select>
            <input
              type="number"
              min={1}
              max={100}
              className="month-input"
              style={{ width: 85 }}
              aria-label="Allocation percent"
              value={asgAllocation}
              onChange={(e) => setAsgAllocation(Number(e.target.value))}
            />
            <span style={{ fontSize: 12, color: '#64748b' }}>%</span>
            <button type="submit" className="btn btn-primary">
              Add Assignment
            </button>
          </form>

          <div style={{ maxHeight: 260, overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: 6 }}>
            <table className="roster-table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left', padding: '6px 10px' }}>Employee</th>
                  <th style={{ textAlign: 'left', padding: '6px 10px' }}>Process</th>
                  <th style={{ textAlign: 'left', padding: '6px 10px' }}>Role</th>
                  <th style={{ textAlign: 'left', padding: '6px 10px' }}>Allocation</th>
                  <th style={{ textAlign: 'right', padding: '6px 10px' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {world.assignments.map((asg) => (
                  <tr key={asg.id}>
                    <td style={{ padding: '6px 10px', fontWeight: 600 }}>
                      {empById.get(asg.employeeId)?.name ?? asg.employeeId}
                    </td>
                    <td style={{ padding: '6px 10px' }}>
                      {procById.get(asg.processId)?.name ?? asg.processId}
                    </td>
                    <td style={{ padding: '6px 10px' }}>
                      <span
                        className={`badge ${asg.isPrimary === false ? 'badge-info' : 'badge-ok'}`}
                      >
                        {asg.isPrimary === false ? 'Backup' : 'Primary'}
                      </span>
                    </td>
                    <td style={{ padding: '6px 10px' }}>{asg.allocationPercent ?? 100}%</td>
                    <td style={{ padding: '6px 10px', textAlign: 'right' }}>
                      <button
                        type="button"
                        className="btn btn-danger-outline"
                        style={{ padding: '3px 8px', fontSize: 11 }}
                        onClick={() => removeAssignment(asg.id)}
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* 3. Holidays */}
      <div className="panel">
        <div className="panel-header">
          <h2 className="panel-title">3. Holidays ({world.publicHolidays.length})</h2>
        </div>
        <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <form
            onSubmit={handleAddHoliday}
            style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}
          >
            <input
              type="date"
              className="month-input"
              aria-label="Holiday date"
              value={holDate}
              onChange={(e) => setHolDate(e.target.value)}
            />
            <input
              type="text"
              className="month-input"
              placeholder="Holiday name"
              aria-label="Holiday name"
              value={holName}
              onChange={(e) => setHolName(e.target.value)}
            />
            <select
              className="month-input"
              aria-label="Holiday pod scope"
              value={holPodId}
              onChange={(e) => setHolPodId(e.target.value)}
            >
              <option value="">All Pods</option>
              {world.pods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <button type="submit" className="btn btn-primary">
              Add Holiday
            </button>
          </form>

          <div style={{ border: '1px solid #e2e8f0', borderRadius: 6 }}>
            <table className="roster-table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left', padding: '6px 10px' }}>Date</th>
                  <th style={{ textAlign: 'left', padding: '6px 10px' }}>Name</th>
                  <th style={{ textAlign: 'left', padding: '6px 10px' }}>Scope</th>
                  <th style={{ textAlign: 'right', padding: '6px 10px' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {world.publicHolidays.map((hol) => (
                  <tr key={hol.id}>
                    <td style={{ padding: '6px 10px', fontWeight: 600 }}>{hol.date}</td>
                    <td style={{ padding: '6px 10px' }}>{hol.name}</td>
                    <td style={{ padding: '6px 10px' }}>
                      {hol.podId ? podById.get(hol.podId)?.name ?? hol.podId : 'All Pods'}
                    </td>
                    <td style={{ padding: '6px 10px', textAlign: 'right' }}>
                      <button
                        type="button"
                        className="btn btn-danger-outline"
                        style={{ padding: '3px 8px', fontSize: 11 }}
                        onClick={() => removeHoliday(hol.id)}
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
