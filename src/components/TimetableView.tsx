import { useMemo, useState } from 'react';
import type { GenerateResult, TimetableEntry, TimetableState } from '../types';
import {
  buildDailySchedule,
  DAYS_OF_WEEK,
  exportTimetableToCsv,
  hexToSoftBg,
} from '../utils/time';

type ViewMode = 'class' | 'staff' | 'master' | 'workload';

interface TimetableViewProps {
  state: TimetableState;
  result: GenerateResult;
  onRegenerate: () => void;
  onAutoBalanceAndRegenerate: () => void;
  onOpenCustomize: () => void;
  onSaveToCloud?: () => Promise<void>;
  saving?: boolean;
  isSaved?: boolean;
}

export function TimetableView({
  state,
  result,
  onRegenerate,
  onAutoBalanceAndRegenerate,
  onOpenCustomize,
  onSaveToCloud,
  saving = false,
  isSaved = false,
}: TimetableViewProps) {
  const [viewMode, setViewMode] = useState<ViewMode>('class');
  const [selectedClassId, setSelectedClassId] = useState<string>('all');
  const [selectedStaffId, setSelectedStaffId] = useState<string>('all');
  const [selectedDay, setSelectedDay] = useState<number>(0);

  const { config, classes, staff } = state;
  const schedule = useMemo(() => buildDailySchedule(config), [config]);

  const classSlotMap = useMemo(() => {
    const map = new Map<string, TimetableEntry>();
    for (const e of result.entries) {
      map.set(`${e.classId}-${e.dayIndex}-${e.periodIndex}`, e);
    }
    return map;
  }, [result.entries]);

  const staffSlotMap = useMemo(() => {
    const map = new Map<string, TimetableEntry>();
    for (const e of result.entries) {
      map.set(`${e.staffId}-${e.dayIndex}-${e.periodIndex}`, e);
    }
    return map;
  }, [result.entries]);

  const visibleClasses =
    selectedClassId === 'all' ? classes : classes.filter((c) => c.id === selectedClassId);
  const visibleStaff =
    selectedStaffId === 'all' ? staff : staff.filter((s) => s.id === selectedStaffId);

  const maxStaffPeriods = Math.max(
    1,
    ...result.staffStats.map((s) => s.totalPeriods),
  );

  const handlePrint = () => window.print();

  const handleExportCsv = () => {
    void exportTimetableToCsv(
      state,
      result.entries,
      viewMode === 'staff' ? 'staff' : 'class',
      viewMode === 'staff'
        ? selectedStaffId === 'all'
          ? undefined
          : selectedStaffId
        : selectedClassId === 'all'
          ? undefined
          : selectedClassId,
    );
  };

  return (
    <div className="timetable-view">
      {/* Verification Status Banner */}
      <div
        className={`verify-banner ${
          result.unscheduled.length === 0 && result.conflicts.isValid
            ? 'verify-ok'
            : result.status === 'partial'
              ? 'verify-warn'
              : 'verify-err'
        }`}
      >
        <div className="verify-main">
          <div className="verify-icon">
            {result.unscheduled.length === 0 && result.conflicts.isValid ? '✓' : '!'}
          </div>
          <div>
            <h3>
              {result.unscheduled.length === 0 && result.conflicts.isValid
                ? 'Conflict-Free Timetable Verified'
                : result.status === 'partial'
                  ? 'Partial Conflict-Free Timetable (0 Overlaps)'
                  : 'Could Not Generate Timetable'}
            </h3>
            <p>{result.message}</p>
          </div>
        </div>
        <div className="verify-metrics">
          <div>
            <span>Scheduled</span>
            <strong>
              {result.conflicts.totalScheduled} / {result.conflicts.totalRequired}
            </strong>
          </div>
          <div>
            <span>Teacher Overlaps</span>
            <strong className={result.conflicts.teacherOverlaps.length === 0 ? 'txt-ok' : 'txt-err'}>
              {result.conflicts.teacherOverlaps.length}
            </strong>
          </div>
          <div>
            <span>Class Overlaps</span>
            <strong className={result.conflicts.classOverlaps.length === 0 ? 'txt-ok' : 'txt-err'}>
              {result.conflicts.classOverlaps.length}
            </strong>
          </div>
          {staff.some((s) => s.minPerDay !== '' && s.minPerDay > 0) && (
            <div>
              <span>Under Min / Day</span>
              <strong
                className={
                  result.conflicts.minPerDayViolations.length === 0 ? 'txt-ok' : 'txt-muted-strong'
                }
              >
                {result.conflicts.minPerDayViolations.length}
              </strong>
            </div>
          )}
          <div>
            <span>Solve Time</span>
            <strong>{result.durationMs.toFixed(1)} ms</strong>
          </div>
        </div>
      </div>

      {/* Unscheduled lessons + min/day note + suggestions */}
      {(result.unscheduled.length > 0 ||
        result.conflicts.minPerDayViolations.length > 0 ||
        result.suggestions.length > 0) && (
        <section
          className={`card no-print ${
            result.unscheduled.length > 0 ? 'callout-card' : 'notice-card'
          }`}
        >
          <h4>
            {result.unscheduled.length > 0
              ? `How to resolve the ${result.unscheduled.length} unscheduled period(s)`
              : `Optional Note — Min Periods / Day (${result.conflicts.minPerDayViolations.length} staff-day(s) below target)`}
          </h4>
          {result.suggestions.length > 0 && (
            <ul className="suggestion-list">
              {result.suggestions.map((s, idx) => (
                <li key={idx}>{s}</li>
              ))}
            </ul>
          )}
          {result.conflicts.minPerDayViolations.length > 0 && (
            <details className="details-block">
              <summary>
                Show staff-days below target ({result.conflicts.minPerDayViolations.length})
              </summary>
              <div className="unscheduled-grid">
                {result.conflicts.minPerDayViolations.map((msg, idx) => (
                  <div className="notice-chip" key={idx}>
                    {msg}
                  </div>
                ))}
              </div>
            </details>
          )}
          {result.unscheduled.length > 0 && (
            <details className="details-block">
              <summary>Show unscheduled lesson details ({result.unscheduled.length})</summary>
              <div className="unscheduled-grid">
                {result.unscheduled.map((u, idx) => (
                  <div className="unscheduled-chip" key={idx}>
                    <strong>{u.className}</strong> — {u.subjectName}
                    <span>{u.reason}</span>
                  </div>
                ))}
              </div>
            </details>
          )}
          <div className="btn-group" style={{ marginTop: 12 }}>
            {result.unscheduled.length > 0 && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={onAutoBalanceAndRegenerate}
              >
                Auto-Balance Subjects &amp; Regenerate
              </button>
            )}
            <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenCustomize}>
              Adjust Staff / Limits in Customize
            </button>
          </div>
        </section>
      )}

      {/* Toolbar */}
      <div className="view-toolbar no-print">
        <div className="segmented-toggle" role="tablist">
          <button
            type="button"
            className={viewMode === 'class' ? 'active' : ''}
            onClick={() => setViewMode('class')}
          >
            Class View
          </button>
          <button
            type="button"
            className={viewMode === 'staff' ? 'active' : ''}
            onClick={() => setViewMode('staff')}
          >
            Staff View
          </button>
          <button
            type="button"
            className={viewMode === 'master' ? 'active' : ''}
            onClick={() => setViewMode('master')}
          >
            Master Grid
          </button>
          <button
            type="button"
            className={viewMode === 'workload' ? 'active' : ''}
            onClick={() => setViewMode('workload')}
          >
            Staff Workload
          </button>
        </div>

        <div className="toolbar-actions">
          {viewMode === 'class' && (
            <select
              className="select-control"
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
            >
              <option value="all">All Classes ({classes.length})</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          {viewMode === 'staff' && (
            <select
              className="select-control"
              value={selectedStaffId}
              onChange={(e) => setSelectedStaffId(e.target.value)}
            >
              <option value="all">All Staff ({staff.length})</option>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
          {viewMode === 'master' && (
            <select
              className="select-control"
              value={selectedDay}
              onChange={(e) => setSelectedDay(Number(e.target.value))}
            >
              {Array.from({ length: config.workingDays }, (_, dIdx) => (
                <option key={dIdx} value={dIdx}>
                  {DAYS_OF_WEEK[dIdx]}
                </option>
              ))}
            </select>
          )}

          {onSaveToCloud && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void onSaveToCloud()}
              disabled={saving}
            >
              {saving ? 'Saving...' : isSaved ? 'Update Saved' : 'Save to Cloud'}
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={onRegenerate}>
            ↻ Shuffle / Regenerate
          </button>
          <button type="button" className="btn btn-secondary" onClick={handleExportCsv}>
            Export / Share CSV
          </button>
          <button type="button" className="btn btn-secondary" onClick={handlePrint}>
            Print / PDF
          </button>
        </div>
      </div>

      {/* Print Header */}
      <div className="print-only print-header">
        <h1>{config.schoolName}</h1>
        <p>
          {config.institutionType} Timetable • {config.workingDays} Days / Week •{' '}
          {config.periodsPerDay} Periods / Day ({config.classDuration} min each)
        </p>
      </div>

      {/* CLASS VIEW */}
      {viewMode === 'class' &&
        visibleClasses.map((cls) => (
          <section className="card timetable-sheet" key={cls.id}>
            <div className="sheet-header">
              <div>
                <h3>{cls.name}</h3>
                <p>
                  {config.schoolName} • Weekly Class Timetable
                </p>
              </div>
              <span className="pill-subtle">
                {result.entries.filter((e) => e.classId === cls.id).length} /{' '}
                {config.workingDays * config.periodsPerDay} periods/week ({config.periodsPerDay}/day)
              </span>
            </div>

            <div className="table-wrapper">
              <table className="tt-table">
                <thead>
                  <tr>
                    <th className="day-col">Day</th>
                    {schedule.map((slot) =>
                      slot.type === 'break' ? (
                        <th key={slot.key} className="break-col-head">
                          <span>{slot.label}</span>
                          <small>
                            {slot.startTime}
                          </small>
                        </th>
                      ) : (
                        <th key={slot.key}>
                          <span>{slot.label}</span>
                          <small>
                            {slot.startTime}–{slot.endTime}
                          </small>
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: config.workingDays }, (_, dIdx) => (
                    <tr key={dIdx}>
                      <td className="day-col">{DAYS_OF_WEEK[dIdx]}</td>
                      {schedule.map((slot) => {
                        if (slot.type === 'break') {
                          return dIdx === 0 ? (
                            <td
                              key={slot.key}
                              rowSpan={config.workingDays}
                              className="break-col-cell"
                            >
                              <div className="vertical-label">
                                {slot.label} ({slot.duration}m)
                              </div>
                            </td>
                          ) : null;
                        }
                        const entry = classSlotMap.get(`${cls.id}-${dIdx}-${slot.periodIndex}`);
                        return (
                          <td key={slot.key} className="tt-cell">
                            {entry ? (
                              <div
                                className="lesson-tile"
                                style={{
                                  backgroundColor: hexToSoftBg(entry.subjectColor),
                                  borderLeftColor: entry.subjectColor,
                                }}
                              >
                                <strong style={{ color: entry.subjectColor }}>
                                  {entry.subjectName}
                                </strong>
                                <span>{entry.staffName}</span>
                              </div>
                            ) : (
                              <div className="free-tile">Free</div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))}

      {/* STAFF VIEW */}
      {viewMode === 'staff' &&
        visibleStaff.map((member) => {
          const stat = result.staffStats.find((s) => s.staffId === member.id);
          return (
            <section className="card timetable-sheet" key={member.id}>
              <div className="sheet-header">
                <div>
                  <h3>{member.name}</h3>
                  <p>
                    {config.schoolName} • Individual Staff Timetable
                  </p>
                </div>
                <span className="pill-subtle">
                  {stat?.totalPeriods ?? 0} taught + {stat?.totalFreePeriods ?? 0} free ={' '}
                  {config.workingDays * config.periodsPerDay} slots/week
                  {stat?.minPerDay !== null || stat?.maxPerDay !== null
                    ? ` (rule: ${stat?.minPerDay ?? 0}–${stat?.maxPerDay ?? config.periodsPerDay}/day)`
                    : ''}
                </span>
              </div>

              <div className="table-wrapper">
                <table className="tt-table">
                  <thead>
                    <tr>
                      <th className="day-col">Day</th>
                      {schedule.map((slot) =>
                        slot.type === 'break' ? (
                          <th key={slot.key} className="break-col-head">
                            <span>{slot.label}</span>
                            <small>{slot.startTime}</small>
                          </th>
                        ) : (
                          <th key={slot.key}>
                            <span>{slot.label}</span>
                            <small>
                              {slot.startTime}–{slot.endTime}
                            </small>
                          </th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {Array.from({ length: config.workingDays }, (_, dIdx) => (
                      <tr key={dIdx}>
                        <td className="day-col">{DAYS_OF_WEEK[dIdx]}</td>
                        {schedule.map((slot) => {
                          if (slot.type === 'break') {
                            return dIdx === 0 ? (
                              <td
                                key={slot.key}
                                rowSpan={config.workingDays}
                                className="break-col-cell"
                              >
                                <div className="vertical-label">
                                  {slot.label} ({slot.duration}m)
                                </div>
                              </td>
                            ) : null;
                          }
                          const entry = staffSlotMap.get(`${member.id}-${dIdx}-${slot.periodIndex}`);
                          return (
                            <td key={slot.key} className="tt-cell">
                              {entry ? (
                                <div
                                  className="lesson-tile"
                                  style={{
                                    backgroundColor: hexToSoftBg(entry.subjectColor),
                                    borderLeftColor: entry.subjectColor,
                                  }}
                                >
                                  <strong style={{ color: entry.subjectColor }}>
                                    {entry.subjectName}
                                  </strong>
                                  <span>{entry.className}</span>
                                </div>
                              ) : (
                                <div className="free-tile">Free</div>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })}

      {/* MASTER GRID (All classes side-by-side for one day to visually verify zero teacher overlap) */}
      {viewMode === 'master' && (
        <section className="card timetable-sheet">
          <div className="sheet-header">
            <div>
              <h3>Master Grid — {DAYS_OF_WEEK[selectedDay]}</h3>
              <p>All classes side-by-side: verify no staff member appears twice in the same column.</p>
            </div>
            <span className="pill-subtle">Day {selectedDay + 1} of {config.workingDays}</span>
          </div>

          <div className="table-wrapper">
            <table className="tt-table">
              <thead>
                <tr>
                  <th className="day-col">Class</th>
                  {schedule.map((slot) =>
                    slot.type === 'break' ? (
                      <th key={slot.key} className="break-col-head">
                        <span>{slot.label}</span>
                        <small>{slot.startTime}</small>
                      </th>
                    ) : (
                      <th key={slot.key}>
                        <span>{slot.label}</span>
                        <small>
                          {slot.startTime}–{slot.endTime}
                        </small>
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {classes.map((cls, cIdx) => (
                  <tr key={cls.id}>
                    <td className="day-col">{cls.name}</td>
                    {schedule.map((slot) => {
                      if (slot.type === 'break') {
                        return cIdx === 0 ? (
                          <td key={slot.key} rowSpan={classes.length} className="break-col-cell">
                            <div className="vertical-label">{slot.label}</div>
                          </td>
                        ) : null;
                      }
                      const entry = classSlotMap.get(`${cls.id}-${selectedDay}-${slot.periodIndex}`);
                      return (
                        <td key={slot.key} className="tt-cell">
                          {entry ? (
                            <div
                              className="lesson-tile"
                              style={{
                                backgroundColor: hexToSoftBg(entry.subjectColor),
                                borderLeftColor: entry.subjectColor,
                              }}
                            >
                              <strong style={{ color: entry.subjectColor }}>
                                {entry.subjectCode || entry.subjectName}
                              </strong>
                              <span>{entry.staffName}</span>
                            </div>
                          ) : (
                            <div className="free-tile">Free</div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* STAFF WORKLOAD */}
      {viewMode === 'workload' && (
        <section className="card">
          <div className="sheet-header">
            <div>
              <h3>Staff Workload Distribution</h3>
              <p>Daily and weekly period counts across all {staff.length} staff members.</p>
            </div>
          </div>

          <div className="table-wrapper">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Staff Member</th>
                  {Array.from({ length: config.workingDays }, (_, dIdx) => (
                    <th key={dIdx} style={{ textAlign: 'center' }}>
                      {DAYS_OF_WEEK[dIdx].slice(0, 3)}
                    </th>
                  ))}
                  <th style={{ minWidth: 165 }}>Weekly Load</th>
                  <th>Min–Peak / Day</th>
                  <th>Free / Week</th>
                </tr>
              </thead>
              <tbody>
                {result.staffStats.map((stat) => {
                  const pct = Math.round((stat.totalPeriods / maxStaffPeriods) * 100);
                  const hasLimit = stat.minPerDay !== null || stat.maxPerDay !== null;
                  return (
                    <tr key={stat.staffId}>
                      <td className="font-bold">
                        {stat.staffName}
                        {hasLimit && (
                          <div className="sub-limit-tag">
                            Rule: {stat.minPerDay ?? 0}–{stat.maxPerDay ?? config.periodsPerDay}/day
                          </div>
                        )}
                      </td>
                      {stat.dailyCounts.map((count, dIdx) => {
                        const underMin = stat.minPerDay !== null && count < stat.minPerDay;
                        const overMax = stat.maxPerDay !== null && count > stat.maxPerDay;
                        return (
                          <td key={dIdx} style={{ textAlign: 'center' }}>
                            <span
                              className={
                                overMax
                                  ? 'count-chip chip-err'
                                  : underMin
                                    ? 'count-chip chip-warn'
                                    : count === 0
                                      ? 'muted-zero'
                                      : 'count-chip'
                              }
                              title={`${count} taught, ${stat.freeDailyCounts[dIdx]} free${underMin ? ` (below min ${stat.minPerDay})` : ''}`}
                            >
                              {count}
                            </span>
                          </td>
                        );
                      })}
                      <td>
                        <div className="load-bar-wrap">
                          <div className="load-bar">
                            <div className="load-bar-fill" style={{ width: `${pct}%` }} />
                          </div>
                          <strong>
                            {stat.totalPeriods}
                            {stat.maxPerWeek ? `/${stat.maxPerWeek}` : ''}
                          </strong>
                        </div>
                      </td>
                      <td>
                        <span className={stat.underMinDayCount > 0 ? 'txt-warn font-bold' : ''}>
                          {stat.minDayCount}–{stat.peakDayCount}
                        </span>
                      </td>
                      <td>
                        <span className="pill-subtle">{stat.totalFreePeriods} free</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
