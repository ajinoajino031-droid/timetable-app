import type { QuickSetupInput } from '../types';
import { getDayEndTime } from '../utils/time';

interface QuickSetupPanelProps {
  input: QuickSetupInput;
  onChange: (next: QuickSetupInput) => void;
  onGenerate: () => void;
  onApplyOnly: () => void;
}

export function QuickSetupPanel({
  input,
  onChange,
  onGenerate,
  onApplyOnly,
}: QuickSetupPanelProps) {
  const days = typeof input.workingDays === 'number' ? input.workingDays : 0;
  const periods = typeof input.periodsPerDay === 'number' ? input.periodsPerDay : 0;
  const classes = typeof input.numClasses === 'number' ? input.numClasses : 0;
  const staffCount = typeof input.numStaff === 'number' ? input.numStaff : 0;
  const duration = typeof input.classDuration === 'number' ? input.classDuration : 0;

  const hasCore = days > 0 && periods > 0 && classes > 0;
  const periodsPerWeek = hasCore || (days > 0 && periods > 0) ? days * periods : 0;
  const dailyClassLessons = periods > 0 && classes > 0 ? periods * classes : 0;
  const totalLessons = days > 0 && periods > 0 && classes > 0 ? periodsPerWeek * classes : 0;
  const avgLoadPerStaff =
    totalLessons > 0 && staffCount > 0 ? (totalLessons / staffCount).toFixed(1) : '-';

  const effMaxPerDay =
    input.maxStaffPeriodsPerDay === '' ? periods : input.maxStaffPeriodsPerDay;
  const effMinPerDay =
    input.minStaffPeriodsPerDay === '' ? 0 : input.minStaffPeriodsPerDay;

  const maxStaffWeeklyCap =
    periods > 0 && days > 0
      ? input.maxStaffPeriodsPerDay === ''
        ? periodsPerWeek
        : Math.min(periodsPerWeek, input.maxStaffPeriodsPerDay * days)
      : 0;
  const totalCapacity = staffCount > 0 ? maxStaffWeeklyCap * staffCount : 0;

  const hasStaffShortage = staffCount > 0 && classes > 0 && staffCount < classes;
  const hasCapacityShortage =
    totalLessons > 0 && staffCount > 0 && totalCapacity < totalLessons;

  const minStaffNeeded =
    dailyClassLessons > 0 && effMaxPerDay > 0
      ? Math.max(classes, Math.ceil(dailyClassLessons / effMaxPerDay))
      : classes;
  const maxStaffForMin =
    dailyClassLessons > 0 && effMinPerDay > 0
      ? Math.floor(dailyClassLessons / effMinPerDay)
      : null;
  const hasMinTooHighForStaff =
    staffCount > 0 && maxStaffForMin !== null && staffCount > maxStaffForMin;
  const hasMinExceedsMax =
    input.minStaffPeriodsPerDay !== '' &&
    input.maxStaffPeriodsPerDay !== '' &&
    input.minStaffPeriodsPerDay > input.maxStaffPeriodsPerDay;

  const freeMinPerDay = periods > 0 ? Math.max(0, periods - effMaxPerDay) : 0;
  const freeMaxPerDay = periods > 0 ? Math.max(0, periods - effMinPerDay) : 0;

  const lunchAfterNum =
    typeof input.lunchAfterPeriod === 'number'
      ? input.lunchAfterPeriod
      : Math.ceil(periods / 2);
  const lunchDurNum =
    typeof input.lunchDuration === 'number' ? input.lunchDuration : 40;

  const previewEndTime =
    periods > 0 && duration > 0 && input.startTime
      ? getDayEndTime({
          schoolName: input.schoolName,
          institutionType: input.institutionType,
          workingDays: days || 5,
          periodsPerDay: periods,
          startTime: input.startTime,
          classDuration: duration,
          breaks: [
            ...(input.includeShortBreaks && periods >= 4
              ? [
                  {
                    id: 'p1',
                    label: 'Short Break',
                    afterPeriod: Math.max(
                      1,
                      Math.min(Math.floor(periods / 3) || 2, periods - 1),
                    ),
                    duration: 10,
                  },
                ]
              : []),
            ...(input.includeLunchBreak && periods >= 3
              ? [
                  {
                    id: 'p2',
                    label: 'Lunch',
                    afterPeriod: Math.max(1, Math.min(lunchAfterNum, periods - 1)),
                    duration: lunchDurNum,
                  },
                ]
              : []),
            ...(input.includeShortBreaks && periods >= 6
              ? [
                  {
                    id: 'p3',
                    label: 'Tea Break',
                    afterPeriod: Math.min(periods - 1, Math.floor((periods * 3) / 4)),
                    duration: 10,
                  },
                ]
              : []),
          ],
        })
      : '-';

  const update = <K extends keyof QuickSetupInput>(key: K, value: QuickSetupInput[K]) => {
    onChange({ ...input, [key]: value });
  };

  const parseNum = (raw: string, min: number, max: number): number | '' => {
    if (raw === '') return '';
    const n = Number(raw);
    if (Number.isNaN(n)) return '';
    return Math.max(min, Math.min(max, n));
  };

  const maxPeriodLimit = periods > 0 ? periods : 12;

  return (
    <div className="quick-setup">
      <div className="hero-banner">
        <div>
          <span className="pill-badge">Smart Auto-Scheduler • Zero Overlap</span>
          <h2>Generate a conflict-free timetable in seconds</h2>
          <p>
            Enter your number of <strong>periods</strong>, <strong>subjects</strong>, and{' '}
            <strong>staff</strong> below. We automatically assign subjects, balance workloads,
            insert breaks, and verify zero teacher or class overlaps.
          </p>
        </div>
        <div className="hero-stats">
          <div className="hero-stat">
            <span>Slots / Class / Week</span>
            <strong>{periodsPerWeek > 0 ? periodsPerWeek : '-'}</strong>
          </div>
          <div className="hero-stat">
            <span>Total Lessons</span>
            <strong>{totalLessons > 0 ? totalLessons : '-'}</strong>
          </div>
          <div className="hero-stat">
            <span>Avg Load / Staff</span>
            <strong>{avgLoadPerStaff}</strong>
          </div>
          <div className="hero-stat">
            <span>Day Ends</span>
            <strong className="timing-val">{previewEndTime}</strong>
          </div>
        </div>
      </div>

      <section className="card">
        <div className="section-title">
          <div>
            <h3>Institution &amp; Core Counts</h3>
            <p>Enter your school or college details to build a fresh timetable.</p>
          </div>
          <div className="segmented-toggle" role="group" aria-label="Institution type">
            {(['School', 'College'] as const).map((type) => (
              <button
                key={type}
                type="button"
                className={input.institutionType === type ? 'active' : ''}
                onClick={() => update('institutionType', type)}
              >
                {type}
              </button>
            ))}
          </div>
        </div>

        <div className="form-grid cols-3">
          <div className="form-group span-2">
            <label htmlFor="qs-school-name">School / College Name</label>
            <input
              id="qs-school-name"
              type="text"
              placeholder="Enter school or college name"
              value={input.schoolName}
              onChange={(e) => update('schoolName', e.target.value)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="qs-days">
              Working Days / Week <span className="req-dot">*</span>
            </label>
            <input
              id="qs-days"
              type="number"
              min={1}
              max={7}
              placeholder="Example: 5"
              value={input.workingDays}
              onChange={(e) => update('workingDays', parseNum(e.target.value, 1, 7))}
            />
          </div>

          <div className="form-group highlight-input">
            <label htmlFor="qs-periods">
              Number of Periods / Day <span className="req-dot">*</span>
            </label>
            <input
              id="qs-periods"
              type="number"
              min={1}
              max={12}
              placeholder="Example: 8"
              value={input.periodsPerDay}
              onChange={(e) => update('periodsPerDay', parseNum(e.target.value, 1, 12))}
            />
            <small className="helper-text">Daily teaching periods (1–12)</small>
          </div>

          <div className="form-group highlight-input">
            <label htmlFor="qs-subjects">
              Number of Subjects <span className="req-dot">*</span>
            </label>
            <input
              id="qs-subjects"
              type="number"
              min={1}
              max={20}
              placeholder="Example: 6"
              value={input.numSubjects}
              onChange={(e) => update('numSubjects', parseNum(e.target.value, 1, 20))}
            />
            <small className="helper-text">Auto-distributed evenly across the week</small>
          </div>

          <div className="form-group highlight-input">
            <label htmlFor="qs-staff">
              Number of Staff <span className="req-dot">*</span>
            </label>
            <input
              id="qs-staff"
              type="number"
              min={1}
              max={50}
              placeholder="Example: 5"
              value={input.numStaff}
              onChange={(e) => update('numStaff', parseNum(e.target.value, 1, 50))}
            />
            <small className="helper-text">
              {classes > 0
                ? `Recommend at least ${classes} for ${classes} class(es)`
                : 'Total teaching staff available'}
            </small>
          </div>

          <div className="form-group">
            <label htmlFor="qs-classes">
              Number of {input.institutionType === 'College' ? 'Batches / Sections' : 'Classes / Sections'}{' '}
              <span className="req-dot">*</span>
            </label>
            <input
              id="qs-classes"
              type="number"
              min={1}
              max={20}
              placeholder="Example: 3"
              value={input.numClasses}
              onChange={(e) => update('numClasses', parseNum(e.target.value, 1, 20))}
            />
          </div>

          <div className="form-group">
            <label htmlFor="qs-start-time">Day Start Time</label>
            <input
              id="qs-start-time"
              type="time"
              value={input.startTime}
              onChange={(e) => update('startTime', e.target.value)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="qs-duration">Period Duration (minutes)</label>
            <input
              id="qs-duration"
              type="number"
              min={15}
              max={120}
              placeholder="Example: 45"
              value={input.classDuration}
              onChange={(e) => update('classDuration', parseNum(e.target.value, 15, 120))}
            />
          </div>
        </div>

        <div className="divider" />

        <div className="options-row">
          <label className="switch-card">
            <input
              type="checkbox"
              checked={input.includeLunchBreak}
              onChange={(e) => update('includeLunchBreak', e.target.checked)}
            />
            <div>
              <strong>Include Lunch Break</strong>
              <span>Adds a lunch slot in the timetable grid</span>
            </div>
          </label>

          {input.includeLunchBreak && (
            <div className="inline-fields">
              <div className="form-group compact">
                <label htmlFor="qs-lunch-after">After Period</label>
                <input
                  id="qs-lunch-after"
                  type="number"
                  min={1}
                  max={Math.max(1, maxPeriodLimit - 1)}
                  placeholder="e.g. 4"
                  value={input.lunchAfterPeriod}
                  onChange={(e) =>
                    update(
                      'lunchAfterPeriod',
                      parseNum(e.target.value, 1, Math.max(1, maxPeriodLimit - 1)),
                    )
                  }
                />
              </div>
              <div className="form-group compact">
                <label htmlFor="qs-lunch-dur">Minutes</label>
                <input
                  id="qs-lunch-dur"
                  type="number"
                  min={10}
                  max={120}
                  placeholder="e.g. 40"
                  value={input.lunchDuration}
                  onChange={(e) => update('lunchDuration', parseNum(e.target.value, 10, 120))}
                />
              </div>
            </div>
          )}

          <label className="switch-card">
            <input
              type="checkbox"
              checked={input.includeShortBreaks}
              onChange={(e) => update('includeShortBreaks', e.target.checked)}
            />
            <div>
              <strong>Include Short Breaks</strong>
              <span>10-min morning / afternoon intervals</span>
            </div>
          </label>

          <div className="form-group compact">
            <label htmlFor="qs-min-day">Min Periods / Staff / Day</label>
            <input
              id="qs-min-day"
              type="number"
              min={0}
              max={maxPeriodLimit}
              placeholder="Optional (e.g. 4)"
              value={input.minStaffPeriodsPerDay}
              onChange={(e) => {
                const nextMin = parseNum(e.target.value, 0, maxPeriodLimit);
                if (
                  nextMin !== '' &&
                  input.maxStaffPeriodsPerDay !== '' &&
                  nextMin > input.maxStaffPeriodsPerDay
                ) {
                  onChange({
                    ...input,
                    minStaffPeriodsPerDay: nextMin,
                    maxStaffPeriodsPerDay: nextMin,
                  });
                } else {
                  update('minStaffPeriodsPerDay', nextMin);
                }
              }}
            />
          </div>

          <div className="form-group compact">
            <label htmlFor="qs-max-day">Max Periods / Staff / Day</label>
            <input
              id="qs-max-day"
              type="number"
              min={1}
              max={maxPeriodLimit}
              placeholder="Optional (e.g. 6)"
              value={input.maxStaffPeriodsPerDay}
              onChange={(e) => {
                const nextMax = parseNum(e.target.value, 1, maxPeriodLimit);
                if (
                  nextMax !== '' &&
                  input.minStaffPeriodsPerDay !== '' &&
                  nextMax < input.minStaffPeriodsPerDay
                ) {
                  onChange({
                    ...input,
                    maxStaffPeriodsPerDay: nextMax,
                    minStaffPeriodsPerDay: nextMax,
                  });
                } else {
                  update('maxStaffPeriodsPerDay', nextMax);
                }
              }}
            />
          </div>
        </div>

        {periods > 0 &&
          (input.minStaffPeriodsPerDay !== '' || input.maxStaffPeriodsPerDay !== '') && (
            <div className="callout callout-info">
              <div className="callout-inline">
                <div>
                  <strong>Staff workload &amp; free-period plan:</strong> With{' '}
                  <strong>{periods}</strong> periods/day, each staff member teaches{' '}
                  <strong>
                    {effMinPerDay}–{effMaxPerDay}
                  </strong>{' '}
                  periods and gets{' '}
                  <strong>
                    {freeMinPerDay}–{freeMaxPerDay}
                  </strong>{' '}
                  free period(s)/day.
                  {dailyClassLessons > 0 && (
                    <span className="callout-sub">
                      Minimum staff needed for {classes} class(es) ({dailyClassLessons}{' '}
                      class-periods/day): <strong>{minStaffNeeded}</strong>
                      {maxStaffForMin !== null && maxStaffForMin >= minStaffNeeded
                        ? ` (recommended range: ${minStaffNeeded}–${maxStaffForMin} staff)`
                        : ''}
                      .
                    </span>
                  )}
                </div>
                {dailyClassLessons > 0 && staffCount !== minStaffNeeded && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => update('numStaff', minStaffNeeded)}
                  >
                    Use {minStaffNeeded} Staff
                  </button>
                )}
              </div>
            </div>
          )}

        {(hasStaffShortage || hasCapacityShortage || hasMinTooHighForStaff || hasMinExceedsMax) && (
          <div className="callout callout-warning">
            <strong>Heads up — capacity check:</strong>
            <ul>
              {hasStaffShortage && (
                <li>
                  You entered <strong>{staffCount} staff</strong> for{' '}
                  <strong>{classes} classes</strong>. Because no staff member can teach two classes
                  simultaneously, at most {staffCount} class(es) can have a class during the same
                  period. Add at least {classes - staffCount} more staff for a 100% full timetable.
                </li>
              )}
              {hasCapacityShortage && (
                <li>
                  With your current max periods/day limit, total staff capacity is{' '}
                  <strong>{totalCapacity} periods/week</strong>, below the{' '}
                  <strong>{totalLessons} required lessons</strong>. Increase the daily limit or add
                  more staff (at least <strong>{minStaffNeeded}</strong> staff).
                </li>
              )}
              {hasMinTooHighForStaff && (
                <li>
                  With <strong>{staffCount} staff</strong> and a minimum of{' '}
                  <strong>{effMinPerDay} periods/day</strong>, staff would need{' '}
                  <strong>{staffCount * effMinPerDay}</strong> periods/day, but there are only{' '}
                  <strong>{dailyClassLessons}</strong> total class-periods/day. Reduce staff to{' '}
                  <strong>{Math.max(1, maxStaffForMin ?? 1)}</strong> or lower Min Periods / Day.
                </li>
              )}
              {hasMinExceedsMax && (
                <li>Min Periods / Day cannot exceed Max Periods / Day.</li>
              )}
            </ul>
          </div>
        )}

        <div className="action-bar">
          <button type="button" className="btn btn-secondary" onClick={onApplyOnly}>
            Apply Counts &amp; Customize Names
          </button>
          <button type="button" className="btn btn-primary btn-lg" onClick={onGenerate}>
            Auto-Fill &amp; Generate Timetable
          </button>
        </div>
      </section>
    </div>
  );
}
