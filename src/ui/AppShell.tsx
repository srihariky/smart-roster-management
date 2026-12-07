import { BrandView } from './BrandView';
import { CompanyView } from './CompanyView';
import { exportCompanyRosterCsv, exportIssuesCsv } from './csvExport';
import { EmployeeView } from './EmployeeView';
import { PodView } from './PodView';
import { ProcessView } from './ProcessView';
import { SettingsView } from './SettingsView';
import { useRosterStore, type AppTab } from './store';
import './styles.css';

const TABS: AppTab[] = ['Company', 'Pod', 'Brand', 'Process', 'Employee', 'Settings'];

export function AppShell() {
  const month = useRosterStore((s) => s.month);
  const activeTab = useRosterStore((s) => s.activeTab);
  const validation = useRosterStore((s) => s.validation);
  const roster = useRosterStore((s) => s.roster);
  const demand = useRosterStore((s) => s.demand);
  const world = useRosterStore((s) => s.world);
  const historyCount = useRosterStore((s) => s.history.length);
  const configDirty = useRosterStore((s) => s.configDirty);

  const setMonth = useRosterStore((s) => s.setMonth);
  const setActiveTab = useRosterStore((s) => s.setActiveTab);
  const generate = useRosterStore((s) => s.generate);
  const resetToSampleData = useRosterStore((s) => s.resetToSampleData);
  const undo = useRosterStore((s) => s.undo);

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-title">
          <h1>Roster Scheduler</h1>
          {validation.errorCount === 0 ? (
            <span className="badge badge-ok">Valid ({validation.warningCount} warn)</span>
          ) : (
            <span className="badge badge-error">
              {validation.errorCount} error{validation.errorCount === 1 ? '' : 's'}
            </span>
          )}
        </div>

        <div className="header-controls">
          <input
            type="month"
            className="month-input"
            aria-label="Target month"
            value={month}
            onChange={(e) => {
              if (e.target.value) setMonth(e.target.value);
            }}
          />
          <button type="button" className="btn btn-primary" onClick={generate}>
            Generate roster
          </button>
          <button
            type="button"
            className="btn"
            disabled={historyCount === 0}
            onClick={undo}
            style={historyCount === 0 ? { opacity: 0.5, cursor: 'not-allowed' } : undefined}
          >
            Undo last change{historyCount > 0 ? ` (${historyCount})` : ''}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => exportCompanyRosterCsv(roster, demand, world)}
          >
            Export Roster CSV
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => exportIssuesCsv(month, validation.issues, world)}
          >
            Export Issues CSV
          </button>
          <button
            type="button"
            className="btn btn-danger-outline"
            onClick={resetToSampleData}
          >
            Reset to sample data
          </button>
        </div>
      </header>

      <nav className="tab-bar" aria-label="Views">
        {TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            className={`tab-btn${activeTab === tab ? ' active' : ''}`}
            onClick={() => setActiveTab(tab)}
          >
            {tab}
          </button>
        ))}
      </nav>

      <main className="app-main">
        {configDirty && (
          <div
            role="status"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              padding: '10px 14px',
              background: '#fef3c7',
              border: '1px solid #fcd34d',
              borderRadius: 8,
              color: '#92400e',
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            <span>Configuration changed. Click Generate roster to refresh.</span>
            <button type="button" className="btn btn-primary" onClick={generate}>
              Generate roster
            </button>
          </div>
        )}

        {activeTab === 'Company' ? (
          <CompanyView />
        ) : activeTab === 'Pod' ? (
          <PodView />
        ) : activeTab === 'Brand' ? (
          <BrandView />
        ) : activeTab === 'Process' ? (
          <ProcessView />
        ) : activeTab === 'Employee' ? (
          <EmployeeView />
        ) : (
          <SettingsView />
        )}
      </main>
    </div>
  );
}
