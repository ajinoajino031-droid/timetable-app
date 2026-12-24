import { useEffect, useState } from 'react';
import './App.css';
import { CustomizePanel } from './components/CustomizePanel';
import { QuickSetupPanel } from './components/QuickSetupPanel';
import { TimetableView } from './components/TimetableView';
import type { GenerateResult, QuickSetupInput, TimetableState } from './types';
import { generateTimetable } from './utils/scheduler';
import {
  autoAssignStaffToSubjects,
  buildStateFromQuickSetup,
  createEmptyState,
  getDefaultQuickInput,
} from './utils/time';

type MainTab = 'quick' | 'customize' | 'timetable';

const STORAGE_KEY = 'timetable-studio-v2';

interface SavedPayload {
  quickInput: QuickSetupInput;
  state: TimetableState;
  result: GenerateResult | null;
}

function loadSavedPayload(): SavedPayload | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedPayload;
    if (!parsed?.state?.config || !parsed?.quickInput) return null;
    // Migrate older saved data missing minPerDay / minStaffPeriodsPerDay fields
    parsed.quickInput.minStaffPeriodsPerDay = parsed.quickInput.minStaffPeriodsPerDay ?? '';
    parsed.state.staff = (parsed.state.staff ?? []).map((member) => ({
      ...member,
      minPerDay: member.minPerDay ?? '',
    }));
    if (parsed.result) {
      parsed.result.conflicts.minPerDayViolations =
        parsed.result.conflicts.minPerDayViolations ?? [];
      parsed.result.staffStats = (parsed.result.staffStats ?? []).map((stat) => ({
        ...stat,
        totalFreePeriods:
          stat.totalFreePeriods ??
          Math.max(
            0,
            parsed.state.config.workingDays * parsed.state.config.periodsPerDay - stat.totalPeriods,
          ),
        minPerDay: stat.minPerDay ?? null,
        freeDailyCounts:
          stat.freeDailyCounts ??
          stat.dailyCounts.map((c) => Math.max(0, parsed.state.config.periodsPerDay - c)),
        minDayCount: stat.minDayCount ?? (stat.dailyCounts.length ? Math.min(...stat.dailyCounts) : 0),
        underMinDayCount: stat.underMinDayCount ?? 0,
      }));
    }
    return parsed;
  } catch {
    return null;
  }
}

function App() {
  const initialSaved = loadSavedPayload();
  const [quickInput, setQuickInput] = useState<QuickSetupInput>(
    initialSaved?.quickInput ?? getDefaultQuickInput(),
  );
  const [state, setState] = useState<TimetableState>(
    initialSaved?.state ?? createEmptyState(),
  );
  const [result, setResult] = useState<GenerateResult | null>(initialSaved?.result ?? null);
  const [quickInputDirty, setQuickInputDirty] = useState(false);
  const [activeTab, setActiveTab] = useState<MainTab>(
    initialSaved?.result ? 'timetable' : 'quick',
  );
  const [notice, setNotice] = useState<{
    kind: 'success' | 'info' | 'warning';
    text: string;
  } | null>(null);

  useEffect(() => {
    try {
      const payload: SavedPayload = { quickInput, state, result };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [quickInput, state, result]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const notify = (kind: 'success' | 'info' | 'warning', text: string) => {
    setNotice({ kind, text });
  };

  const runGenerate = (targetState: TimetableState) => {
    const res = generateTimetable(targetState);
    setResult(res);
    if (res.status === 'complete') {
      notify('success', res.message);
      setActiveTab('timetable');
    } else if (res.status === 'partial') {
      notify('warning', res.message);
      setActiveTab('timetable');
    } else {
      notify('warning', res.message);
    }
  };

  const handleQuickInputChange = (next: QuickSetupInput) => {
    setQuickInput(next);
    setQuickInputDirty(true);
  };

  const isQuickInputValid = (inp: QuickSetupInput): boolean => {
    const missing: string[] = [];
    if (inp.workingDays === '' || inp.workingDays < 1) missing.push('Working Days');
    if (inp.periodsPerDay === '' || inp.periodsPerDay < 1) missing.push('Number of Periods / Day');
    if (inp.numSubjects === '' || inp.numSubjects < 1) missing.push('Number of Subjects');
    if (inp.numStaff === '' || inp.numStaff < 1) missing.push('Number of Staff');
    if (inp.numClasses === '' || inp.numClasses < 1) missing.push('Number of Classes');
    if (missing.length > 0) {
      notify('warning', `Please enter: ${missing.join(', ')}.`);
      return false;
    }
    return true;
  };

  const handleQuickGenerate = () => {
    if (!isQuickInputValid(quickInput)) return;
    const nextState = buildStateFromQuickSetup(quickInput);
    setState(nextState);
    setQuickInputDirty(false);
    runGenerate(nextState);
  };

  const handleQuickApplyOnly = () => {
    if (!isQuickInputValid(quickInput)) return;
    const nextState = buildStateFromQuickSetup(quickInput);
    setState(nextState);
    setQuickInputDirty(false);
    setResult(null);
    setActiveTab('customize');
    notify(
      'info',
      `Created ${nextState.classes.length} class(es), ${nextState.subjects.length} subject(s), and ${nextState.staff.length} staff. Customize names or rules, then click Generate.`,
    );
  };

  const handleCustomizeGenerate = () => {
    setQuickInputDirty(false);
    runGenerate(state);
  };

  const handleAutoBalanceAndRegenerate = () => {
    const balancedStaff = autoAssignStaffToSubjects(state.staff, state.subjects, state.classes);
    const nextState: TimetableState = { ...state, staff: balancedStaff };
    setState(nextState);
    setQuickInputDirty(false);
    runGenerate(nextState);
  };

  const handleReset = () => {
    setQuickInput(getDefaultQuickInput());
    setState(createEmptyState());
    setQuickInputDirty(false);
    setResult(null);
    setActiveTab('quick');
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
    notify('info', 'All fields cleared.');
  };

  return (
    <div className="app-shell">
      <header className="top-nav no-print">
        <div className="nav-inner">
          <div className="brand">
            <div className="brand-mark" aria-hidden="true">
              <span />
              <span />
              <span />
              <span />
            </div>
            <div>
              <h1>Timetable Studio</h1>
              <p>Conflict-free school &amp; college scheduler</p>
            </div>
          </div>

          <nav className="main-tabs" aria-label="Main navigation">
            <button
              type="button"
              className={`main-tab ${activeTab === 'quick' ? 'active' : ''}`}
              onClick={() => setActiveTab('quick')}
            >
              1. Quick Setup
            </button>
            <button
              type="button"
              className={`main-tab ${activeTab === 'customize' ? 'active' : ''}`}
              onClick={() => setActiveTab('customize')}
            >
              2. Customize
            </button>
            <button
              type="button"
              className={`main-tab ${activeTab === 'timetable' ? 'active' : ''}`}
              onClick={() => {
                if (quickInputDirty) {
                  handleQuickGenerate();
                } else if (!result) {
                  if (state.classes.length === 0 || state.subjects.length === 0 || state.staff.length === 0) {
                    setActiveTab('quick');
                    notify('info', 'Enter your timetable details in Quick Setup first.');
                  } else {
                    runGenerate(state);
                  }
                } else {
                  setActiveTab('timetable');
                }
              }}
            >
              3. Timetable
              {result && result.status === 'complete' && (
                <span className="nav-ok-dot" title="Verified conflict-free" />
              )}
            </button>
          </nav>

          <button type="button" className="btn btn-ghost btn-sm" onClick={handleReset}>
            Reset
          </button>
        </div>
      </header>

      <main className="main-container">
        {notice && (
          <div className={`toast toast-${notice.kind} no-print`} role="status">
            <span>{notice.text}</span>
            <button
              type="button"
              className="toast-close"
              onClick={() => setNotice(null)}
              aria-label="Dismiss notification"
            >
              ×
            </button>
          </div>
        )}

        {activeTab === 'quick' && (
          <QuickSetupPanel
            input={quickInput}
            onChange={handleQuickInputChange}
            onGenerate={handleQuickGenerate}
            onApplyOnly={handleQuickApplyOnly}
          />
        )}

        {activeTab === 'customize' && (
          <CustomizePanel
            state={state}
            onChange={setState}
            onGenerate={handleCustomizeGenerate}
            onNotify={notify}
          />
        )}

        {activeTab === 'timetable' && result && (
          <TimetableView
            state={state}
            result={result}
            onRegenerate={handleCustomizeGenerate}
            onAutoBalanceAndRegenerate={handleAutoBalanceAndRegenerate}
            onOpenCustomize={() => setActiveTab('customize')}
          />
        )}

        {activeTab === 'timetable' && !result && (
          <section className="card empty-state-card">
            <h3>No timetable generated yet</h3>
            <p>Use Quick Setup to generate a conflict-free timetable from your counts.</p>
            <button type="button" className="btn btn-primary" onClick={() => setActiveTab('quick')}>
              Go to Quick Setup
            </button>
          </section>
        )}
      </main>

      <footer className="app-footer no-print">
        <p>
          Changes are saved automatically in your browser. Zero teacher &amp; class overlap is
          verified on every generated timetable.
        </p>
      </footer>
    </div>
  );
}

export default App;
