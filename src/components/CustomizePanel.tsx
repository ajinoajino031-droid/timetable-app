import { useState } from 'react';
import type { TimetableState } from '../types';
import {
  autoAssignStaffToSubjects,
  createId,
  DAYS_OF_WEEK,
  distributePeriodsEvenly,
  isStaffAvailable,
  makeShortCode,
  slotKey,
  SUBJECT_COLORS,
} from '../utils/time';

type CustomizeTab = 'timings' | 'classes' | 'subjects' | 'staff' | 'matrix' | 'availability';

interface CustomizePanelProps {
  state: TimetableState;
  onChange: (next: TimetableState) => void;
  onGenerate: () => void;
  onNotify: (kind: 'success' | 'info' | 'warning', text: string) => void;
}

export function CustomizePanel({
  state,
  onChange,
  onGenerate,
  onNotify,
}: CustomizePanelProps) {
  const [activeTab, setActiveTab] = useState<CustomizeTab>('staff');
  const [selectedAvailabilityStaffId, setSelectedAvailabilityStaffId] = useState<string>(
    state.staff[0]?.id ?? '',
  );

  const { config, classes, subjects, staff, classSubjectPeriods } = state;
  const totalSlotsPerClass = config.workingDays * config.periodsPerDay;

  const activeAvailStaff =
    staff.find((s) => s.id === selectedAvailabilityStaffId) ?? staff[0] ?? null;

  // --- Breaks & Timings ---
  const addBreak = () => {
    const after = Math.max(1, Math.min(Math.floor(config.periodsPerDay / 2) || 1, config.periodsPerDay - 1));
    onChange({
      ...state,
      config: {
        ...config,
        breaks: [
          ...config.breaks,
          { id: createId('brk'), label: 'Break', afterPeriod: after, duration: 15 },
        ],
      },
    });
  };

  const removeBreak = (id: string) => {
    onChange({
      ...state,
      config: {
        ...config,
        breaks: config.breaks.filter((b) => b.id !== id),
      },
    });
  };

  // --- Classes ---
  const addClass = () => {
    const id = createId('cls');
    const name = `${config.institutionType === 'College' ? 'Batch' : 'Class'} ${classes.length + 1}`;
    const subjectIds = subjects.map((s) => s.id);
    onChange({
      ...state,
      classes: [...classes, { id, name }],
      classSubjectPeriods: {
        ...classSubjectPeriods,
        [id]: distributePeriodsEvenly(totalSlotsPerClass, subjectIds),
      },
    });
  };

  const removeClass = (classId: string) => {
    const nextMatrix = { ...classSubjectPeriods };
    delete nextMatrix[classId];
    onChange({
      ...state,
      classes: classes.filter((c) => c.id !== classId),
      staff: staff.map((s) => ({
        ...s,
        classIds: s.classIds.filter((cid) => cid !== classId),
      })),
      classSubjectPeriods: nextMatrix,
    });
  };

  // --- Subjects ---
  const addSubject = () => {
    const id = createId('sub');
    const name = `Subject ${subjects.length + 1}`;
    const color = SUBJECT_COLORS[subjects.length % SUBJECT_COLORS.length];
    onChange({
      ...state,
      subjects: [...subjects, { id, name, shortCode: makeShortCode(name, subjects.length + 1), color }],
    });
  };

  const removeSubject = (subjectId: string) => {
    const nextMatrix: TimetableState['classSubjectPeriods'] = {};
    for (const cls of classes) {
      const row = { ...(classSubjectPeriods[cls.id] ?? {}) };
      delete row[subjectId];
      nextMatrix[cls.id] = row;
    }
    onChange({
      ...state,
      subjects: subjects.filter((s) => s.id !== subjectId),
      staff: staff.map((s) => ({
        ...s,
        subjectIds: s.subjectIds.filter((sid) => sid !== subjectId),
      })),
      classSubjectPeriods: nextMatrix,
    });
  };

  // --- Staff ---
  const addStaff = () => {
    const id = createId('stf');
    const nextStaff = [
      ...staff,
      {
        id,
        name: `Staff ${staff.length + 1}`,
        subjectIds: [],
        classIds: [],
        minPerDay: '' as const,
        maxPerDay: '' as const,
        maxPerWeek: '' as const,
        unavailableSlots: {},
      },
    ];
    onChange({ ...state, staff: nextStaff });
    setSelectedAvailabilityStaffId(id);
  };

  const removeStaff = (staffId: string) => {
    const nextStaff = staff.filter((s) => s.id !== staffId);
    onChange({ ...state, staff: nextStaff });
    if (selectedAvailabilityStaffId === staffId) {
      setSelectedAvailabilityStaffId(nextStaff[0]?.id ?? '');
    }
  };

  const toggleStaffSubject = (staffId: string, subjectId: string) => {
    onChange({
      ...state,
      staff: staff.map((s) => {
        if (s.id !== staffId) return s;
        const exists = s.subjectIds.includes(subjectId);
        return {
          ...s,
          subjectIds: exists
            ? s.subjectIds.filter((id) => id !== subjectId)
            : [...s.subjectIds, subjectId],
        };
      }),
    });
  };

  const toggleStaffClass = (staffId: string, classId: string) => {
    onChange({
      ...state,
      staff: staff.map((s) => {
        if (s.id !== staffId) return s;
        const exists = s.classIds.includes(classId);
        return {
          ...s,
          classIds: exists
            ? s.classIds.filter((id) => id !== classId)
            : [...s.classIds, classId],
        };
      }),
    });
  };

  const handleAutoAssignStaff = () => {
    const updated = autoAssignStaffToSubjects(staff, subjects, classes);
    onChange({ ...state, staff: updated });
    onNotify('success', 'Balanced subject assignments across all staff.');
  };

  // --- Subject Periods Matrix ---
  const updateMatrixValue = (classId: string, subjectId: string, value: number) => {
    onChange({
      ...state,
      classSubjectPeriods: {
        ...classSubjectPeriods,
        [classId]: {
          ...(classSubjectPeriods[classId] ?? {}),
          [subjectId]: Math.max(0, value),
        },
      },
    });
  };

  const autoBalanceAllClasses = () => {
    const nextMatrix: TimetableState['classSubjectPeriods'] = {};
    const subjectIds = subjects.map((s) => s.id);
    for (const cls of classes) {
      nextMatrix[cls.id] = distributePeriodsEvenly(totalSlotsPerClass, subjectIds);
    }
    onChange({ ...state, classSubjectPeriods: nextMatrix });
    onNotify(
      'success',
      `Distributed ${totalSlotsPerClass} periods/week evenly across ${subjects.length} subjects for every class.`,
    );
  };

  const copyFirstClassRow = () => {
    if (classes.length < 2) return;
    const firstRow = classSubjectPeriods[classes[0].id] ?? {};
    const nextMatrix: TimetableState['classSubjectPeriods'] = {};
    for (const cls of classes) {
      nextMatrix[cls.id] = { ...firstRow };
    }
    onChange({ ...state, classSubjectPeriods: nextMatrix });
    onNotify('info', `Copied "${classes[0].name}" subject periods to all other classes.`);
  };

  // --- Availability ---
  const toggleSlot = (staffId: string, dIdx: number, pIdx: number) => {
    const key = slotKey(dIdx, pIdx);
    onChange({
      ...state,
      staff: staff.map((s) => {
        if (s.id !== staffId) return s;
        const nextUnavailable = { ...s.unavailableSlots };
        if (nextUnavailable[key]) {
          delete nextUnavailable[key];
        } else {
          nextUnavailable[key] = true;
        }
        return { ...s, unavailableSlots: nextUnavailable };
      }),
    });
  };

  const setDayAvailability = (staffId: string, dIdx: number, available: boolean) => {
    onChange({
      ...state,
      staff: staff.map((s) => {
        if (s.id !== staffId) return s;
        const nextUnavailable = { ...s.unavailableSlots };
        for (let p = 0; p < config.periodsPerDay; p++) {
          const key = slotKey(dIdx, p);
          if (available) delete nextUnavailable[key];
          else nextUnavailable[key] = true;
        }
        return { ...s, unavailableSlots: nextUnavailable };
      }),
    });
  };

  const setAllAvailability = (staffId: string, available: boolean) => {
    onChange({
      ...state,
      staff: staff.map((s) => {
        if (s.id !== staffId) return s;
        if (available) return { ...s, unavailableSlots: {} };
        const nextUnavailable: Record<string, boolean> = {};
        for (let d = 0; d < config.workingDays; d++) {
          for (let p = 0; p < config.periodsPerDay; p++) {
            nextUnavailable[slotKey(d, p)] = true;
          }
        }
        return { ...s, unavailableSlots: nextUnavailable };
      }),
    });
  };

  const tabs: { id: CustomizeTab; label: string; count?: number }[] = [
    { id: 'timings', label: 'Timings & Breaks' },
    { id: 'classes', label: 'Classes', count: classes.length },
    { id: 'subjects', label: 'Subjects', count: subjects.length },
    { id: 'staff', label: 'Staff & Assignments', count: staff.length },
    { id: 'matrix', label: 'Periods / Week' },
    { id: 'availability', label: 'Availability' },
  ];

  return (
    <div className="customize-panel">
      <div className="subtab-bar">
        <div className="subtabs" role="tablist">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              className={`subtab ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              <span>{tab.label}</span>
              {tab.count !== undefined && <span className="count-pill">{tab.count}</span>}
            </button>
          ))}
        </div>
        <button type="button" className="btn btn-primary" onClick={onGenerate}>
          Generate Timetable
        </button>
      </div>

      {/* TIMINGS & BREAKS */}
      {activeTab === 'timings' && (
        <section className="card">
          <div className="section-title">
            <div>
              <h3>Timings &amp; Optional Breaks</h3>
              <p>Changes automatically update clock times and break columns in the output.</p>
            </div>
            <button type="button" className="btn btn-secondary" onClick={addBreak}>
              + Add Break
            </button>
          </div>

          <div className="form-grid cols-3">
            <div className="form-group span-2">
              <label>School / College Name</label>
              <input
                type="text"
                value={config.schoolName}
                onChange={(e) =>
                  onChange({ ...state, config: { ...config, schoolName: e.target.value } })
                }
              />
            </div>
            <div className="form-group">
              <label>Day Start Time</label>
              <input
                type="time"
                value={config.startTime}
                onChange={(e) =>
                  onChange({ ...state, config: { ...config, startTime: e.target.value } })
                }
              />
            </div>
            <div className="form-group">
              <label>Working Days / Week</label>
              <input
                type="number"
                min={1}
                max={7}
                value={config.workingDays}
                onChange={(e) =>
                  onChange({
                    ...state,
                    config: {
                      ...config,
                      workingDays: Math.max(1, Math.min(7, Number(e.target.value) || 1)),
                    },
                  })
                }
              />
            </div>
            <div className="form-group">
              <label>Periods / Day</label>
              <input
                type="number"
                min={1}
                max={12}
                value={config.periodsPerDay}
                onChange={(e) =>
                  onChange({
                    ...state,
                    config: {
                      ...config,
                      periodsPerDay: Math.max(1, Math.min(12, Number(e.target.value) || 1)),
                    },
                  })
                }
              />
            </div>
            <div className="form-group">
              <label>Period Duration (minutes)</label>
              <input
                type="number"
                min={10}
                max={180}
                value={config.classDuration}
                onChange={(e) =>
                  onChange({
                    ...state,
                    config: {
                      ...config,
                      classDuration: Math.max(10, Math.min(180, Number(e.target.value) || 45)),
                    },
                  })
                }
              />
            </div>
          </div>

          {classes.some((cls) => {
            const row = classSubjectPeriods[cls.id] ?? {};
            const sum = subjects.reduce((acc, s) => acc + (row[s.id] ?? 0), 0);
            return sum !== totalSlotsPerClass;
          }) && (
            <div className="callout callout-info">
              <div className="callout-inline">
                <div>
                  <strong>Weekly subject periods need updating:</strong> Your grid now has{' '}
                  <strong>
                    {config.workingDays} × {config.periodsPerDay} = {totalSlotsPerClass}
                  </strong>{' '}
                  periods/week per class, which differs from the currently entered subject totals.
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={autoBalanceAllClasses}
                >
                  Re-balance All Classes to {totalSlotsPerClass}/week
                </button>
              </div>
            </div>
          )}

          <div className="divider" />
          <h4 className="subsection-title">Breaks ({config.breaks.length})</h4>
          {config.breaks.length === 0 ? (
            <p className="empty-message">
              No breaks configured. Click <strong>+ Add Break</strong> if needed.
            </p>
          ) : (
            <div className="list">
              {config.breaks.map((brk) => (
                <div className="break-row" key={brk.id}>
                  <input
                    type="text"
                    placeholder="Break name"
                    value={brk.label}
                    onChange={(e) =>
                      onChange({
                        ...state,
                        config: {
                          ...config,
                          breaks: config.breaks.map((b) =>
                            b.id === brk.id ? { ...b, label: e.target.value } : b,
                          ),
                        },
                      })
                    }
                  />
                  <div className="inline-labeled">
                    <span>After P</span>
                    <input
                      type="number"
                      min={1}
                      max={Math.max(1, config.periodsPerDay - 1)}
                      value={brk.afterPeriod}
                      onChange={(e) =>
                        onChange({
                          ...state,
                          config: {
                            ...config,
                            breaks: config.breaks.map((b) =>
                              b.id === brk.id
                                ? {
                                    ...b,
                                    afterPeriod: Math.max(
                                      1,
                                      Math.min(config.periodsPerDay - 1, Number(e.target.value) || 1),
                                    ),
                                  }
                                : b,
                            ),
                          },
                        })
                      }
                    />
                  </div>
                  <div className="inline-labeled">
                    <input
                      type="number"
                      min={5}
                      max={120}
                      value={brk.duration}
                      onChange={(e) =>
                        onChange({
                          ...state,
                          config: {
                            ...config,
                            breaks: config.breaks.map((b) =>
                              b.id === brk.id
                                ? { ...b, duration: Math.max(5, Number(e.target.value) || 10) }
                                : b,
                            ),
                          },
                        })
                      }
                    />
                    <span>min</span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-danger-soft btn-sm"
                    onClick={() => removeBreak(brk.id)}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* CLASSES */}
      {activeTab === 'classes' && (
        <section className="card">
          <div className="section-title">
            <div>
              <h3>Classes / Sections</h3>
              <p>Renaming a class updates all assignments and timetables automatically.</p>
            </div>
            <button type="button" className="btn btn-secondary" onClick={addClass}>
              + Add Class
            </button>
          </div>
          {classes.length === 0 ? (
            <p className="empty-message">No classes added yet.</p>
          ) : (
            <div className="list">
              {classes.map((cls, idx) => (
                <div className="list-row" key={cls.id}>
                  <span className="number">{idx + 1}</span>
                  <input
                    type="text"
                    value={cls.name}
                    placeholder="e.g. Grade 10-A"
                    onChange={(e) =>
                      onChange({
                        ...state,
                        classes: classes.map((c) =>
                          c.id === cls.id ? { ...c, name: e.target.value } : c,
                        ),
                      })
                    }
                  />
                  <button
                    type="button"
                    className="btn btn-danger-soft btn-sm"
                    onClick={() => removeClass(cls.id)}
                    disabled={classes.length <= 1}
                    title={classes.length <= 1 ? 'At least one class is required' : 'Remove class'}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* SUBJECTS */}
      {activeTab === 'subjects' && (
        <section className="card">
          <div className="section-title">
            <div>
              <h3>Subjects</h3>
              <p>Customize subject names, short codes, and color tags.</p>
            </div>
            <button type="button" className="btn btn-secondary" onClick={addSubject}>
              + Add Subject
            </button>
          </div>
          {subjects.length === 0 ? (
            <p className="empty-message">No subjects added yet.</p>
          ) : (
            <div className="table-wrapper">
              <table className="data-table">
                <thead>
                  <tr>
                    <th style={{ width: 48 }}>#</th>
                    <th>Subject Name</th>
                    <th style={{ width: 140 }}>Short Code</th>
                    <th style={{ width: 90 }}>Color</th>
                    <th style={{ width: 110 }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {subjects.map((sub, idx) => (
                    <tr key={sub.id}>
                      <td>{idx + 1}</td>
                      <td>
                        <input
                          type="text"
                          value={sub.name}
                          onChange={(e) =>
                            onChange({
                              ...state,
                              subjects: subjects.map((s) =>
                                s.id === sub.id ? { ...s, name: e.target.value } : s,
                              ),
                            })
                          }
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          maxLength={6}
                          value={sub.shortCode}
                          onChange={(e) =>
                            onChange({
                              ...state,
                              subjects: subjects.map((s) =>
                                s.id === sub.id
                                  ? { ...s, shortCode: e.target.value.toUpperCase() }
                                  : s,
                              ),
                            })
                          }
                        />
                      </td>
                      <td>
                        <input
                          type="color"
                          className="color-input"
                          value={sub.color}
                          onChange={(e) =>
                            onChange({
                              ...state,
                              subjects: subjects.map((s) =>
                                s.id === sub.id ? { ...s, color: e.target.value } : s,
                              ),
                            })
                          }
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-danger-soft btn-sm"
                          onClick={() => removeSubject(sub.id)}
                          disabled={subjects.length <= 1}
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* STAFF */}
      {activeTab === 'staff' && (
        <section className="card">
          <div className="section-title">
            <div>
              <h3>Staff &amp; Subject Assignments</h3>
              <p>
                Click subject chips to assign teachers. Leave classes empty if a staff member can
                teach all classes.
              </p>
            </div>
            <div className="btn-group">
              <button type="button" className="btn btn-secondary" onClick={handleAutoAssignStaff}>
                Auto-Balance Subjects
              </button>
              <button type="button" className="btn btn-secondary" onClick={addStaff}>
                + Add Staff
              </button>
            </div>
          </div>

          <div className="teacher-list">
            {staff.some((m) => m.subjectIds.length === 0) && (
              <div className="callout callout-warning" style={{ marginTop: 0 }}>
                <div className="callout-inline">
                  <div>
                    <strong>Unassigned staff detected:</strong>{' '}
                    {staff
                      .filter((m) => m.subjectIds.length === 0)
                      .map((m) => m.name)
                      .join(', ')}{' '}
                    have no subjects assigned yet and <strong>cannot be scheduled</strong> until you
                    select their subjects or click Auto-Balance Subjects.
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleAutoAssignStaff}
                  >
                    Auto-Balance Subjects
                  </button>
                </div>
              </div>
            )}
            {staff.map((member, idx) => (
              <div className="teacher-card" key={member.id}>
                <div className="teacher-header">
                  <div className="teacher-title-row">
                    <span className="number">{idx + 1}</span>
                    <input
                      type="text"
                      className="inline-name-input"
                      value={member.name}
                      placeholder="Staff Name"
                      onChange={(e) =>
                        onChange({
                          ...state,
                          staff: staff.map((s) =>
                            s.id === member.id ? { ...s, name: e.target.value } : s,
                          ),
                        })
                      }
                    />
                  </div>
                  <button
                    type="button"
                    className="btn btn-danger-soft btn-sm"
                    onClick={() => removeStaff(member.id)}
                    disabled={staff.length <= 1}
                  >
                    Remove
                  </button>
                </div>

                <div className="teacher-subsection">
                  <label>Subjects this staff member can teach</label>
                  <div className="chip-grid">
                    {subjects.map((sub) => {
                      const selected = member.subjectIds.includes(sub.id);
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          className={`chip ${selected ? 'selected' : ''}`}
                          style={
                            selected
                              ? { borderColor: sub.color, backgroundColor: `${sub.color}18`, color: sub.color }
                              : undefined
                          }
                          onClick={() => toggleStaffSubject(member.id, sub.id)}
                        >
                          <span className="chip-dot" style={{ backgroundColor: sub.color }} />
                          {sub.name}
                        </button>
                      );
                    })}
                  </div>
                  {member.subjectIds.length === 0 && (
                    <small className="warning-text">
                      Select at least one subject so this staff member can be scheduled.
                    </small>
                  )}
                </div>

                <div className="teacher-subsection">
                  <label>Allowed Classes (optional — none selected means ALL classes)</label>
                  <div className="chip-grid">
                    {classes.map((cls) => {
                      const selected = member.classIds.includes(cls.id);
                      return (
                        <button
                          key={cls.id}
                          type="button"
                          className={`chip ${selected ? 'selected-neutral' : ''}`}
                          onClick={() => toggleStaffClass(member.id, cls.id)}
                        >
                          {cls.name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="teacher-limits three-col">
                  <div className="form-group">
                    <label>Min Periods / Day</label>
                    <input
                      type="number"
                      min={0}
                      max={config.periodsPerDay}
                      placeholder="No min (e.g. 4)"
                      value={member.minPerDay}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const nextMin =
                          raw === ''
                            ? ''
                            : Math.max(0, Math.min(config.periodsPerDay, Number(raw) || 0));
                        onChange({
                          ...state,
                          staff: staff.map((s) => {
                            if (s.id !== member.id) return s;
                            const nextMax =
                              nextMin !== '' && s.maxPerDay !== '' && nextMin > s.maxPerDay
                                ? nextMin
                                : s.maxPerDay;
                            return { ...s, minPerDay: nextMin, maxPerDay: nextMax };
                          }),
                        });
                      }}
                    />
                  </div>
                  <div className="form-group">
                    <label>Max Periods / Day</label>
                    <input
                      type="number"
                      min={1}
                      max={config.periodsPerDay}
                      placeholder={`No limit (max ${config.periodsPerDay})`}
                      value={member.maxPerDay}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const nextMax =
                          raw === ''
                            ? ''
                            : Math.max(1, Math.min(config.periodsPerDay, Number(raw) || 1));
                        onChange({
                          ...state,
                          staff: staff.map((s) => {
                            if (s.id !== member.id) return s;
                            const nextMin =
                              nextMax !== '' && s.minPerDay !== '' && nextMax < s.minPerDay
                                ? nextMax
                                : s.minPerDay;
                            return { ...s, maxPerDay: nextMax, minPerDay: nextMin };
                          }),
                        });
                      }}
                    />
                  </div>
                  <div className="form-group">
                    <label>Max Periods / Week</label>
                    <input
                      type="number"
                      min={1}
                      max={totalSlotsPerClass}
                      placeholder={`No limit (max ${totalSlotsPerClass})`}
                      value={member.maxPerWeek}
                      onChange={(e) =>
                        onChange({
                          ...state,
                          staff: staff.map((s) =>
                            s.id === member.id
                              ? {
                                  ...s,
                                  maxPerWeek:
                                    e.target.value === ''
                                      ? ''
                                      : Math.max(1, Number(e.target.value) || 1),
                                }
                              : s,
                          ),
                        })
                      }
                    />
                  </div>
                </div>
                {(member.minPerDay !== '' || member.maxPerDay !== '') && (
                  <small className="helper-text free-summary">
                    Free periods / day:{' '}
                    <strong>
                      {Math.max(
                        0,
                        config.periodsPerDay -
                          (member.maxPerDay === '' ? config.periodsPerDay : member.maxPerDay),
                      )}
                      –
                      {Math.max(
                        0,
                        config.periodsPerDay - (member.minPerDay === '' ? 0 : member.minPerDay),
                      )}
                    </strong>{' '}
                    (out of {config.periodsPerDay} periods/day)
                  </small>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* PERIODS MATRIX */}
      {activeTab === 'matrix' && (
        <section className="card">
          <div className="section-title">
            <div>
              <h3>Periods / Week per Class</h3>
              <p>
                Each class has <strong>{totalSlotsPerClass}</strong> slots/week ({config.workingDays}{' '}
                days × {config.periodsPerDay} periods).
              </p>
            </div>
            <div className="btn-group">
              {classes.length > 1 && (
                <button type="button" className="btn btn-secondary" onClick={copyFirstClassRow}>
                  Copy First Row to All
                </button>
              )}
              <button type="button" className="btn btn-secondary" onClick={autoBalanceAllClasses}>
                Auto-Balance All Classes
              </button>
            </div>
          </div>

          <div className="table-wrapper">
            <table className="data-table matrix-table">
              <thead>
                <tr>
                  <th className="sticky-col">Class</th>
                  {subjects.map((sub) => (
                    <th key={sub.id}>
                      <div className="th-subject">
                        <span className="chip-dot" style={{ backgroundColor: sub.color }} />
                        <span>{sub.shortCode || sub.name}</span>
                      </div>
                      <small>{sub.name}</small>
                    </th>
                  ))}
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {classes.map((cls) => {
                  const row = classSubjectPeriods[cls.id] ?? {};
                  const rowTotal = subjects.reduce((sum, s) => sum + (row[s.id] ?? 0), 0);
                  const isExact = rowTotal === totalSlotsPerClass;
                  const isOver = rowTotal > totalSlotsPerClass;
                  return (
                    <tr key={cls.id}>
                      <td className="sticky-col font-bold">{cls.name}</td>
                      {subjects.map((sub) => (
                        <td key={sub.id}>
                          <input
                            type="number"
                            min={0}
                            max={totalSlotsPerClass}
                            className="matrix-input"
                            value={row[sub.id] ?? 0}
                            onChange={(e) =>
                              updateMatrixValue(cls.id, sub.id, Number(e.target.value) || 0)
                            }
                          />
                        </td>
                      ))}
                      <td>
                        <span
                          className={`status-pill ${
                            isOver ? 'pill-error' : isExact ? 'pill-ok' : 'pill-warn'
                          }`}
                        >
                          {rowTotal} / {totalSlotsPerClass}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* AVAILABILITY */}
      {activeTab === 'availability' && (
        <section className="card">
          <div className="section-title">
            <div>
              <h3>Staff Availability</h3>
              <p>Green means available. Click any cell to mark a staff member unavailable.</p>
            </div>
            {activeAvailStaff && (
              <div className="btn-group">
                <select
                  className="select-control"
                  value={activeAvailStaff.id}
                  onChange={(e) => setSelectedAvailabilityStaffId(e.target.value)}
                >
                  {staff.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setAllAvailability(activeAvailStaff.id, true)}
                >
                  All Available
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setAllAvailability(activeAvailStaff.id, false)}
                >
                  All Off
                </button>
              </div>
            )}
          </div>

          {activeAvailStaff ? (
            <div className="table-wrapper">
              <table className="data-table avail-table">
                <thead>
                  <tr>
                    <th>Day</th>
                    {Array.from({ length: config.periodsPerDay }, (_, pIdx) => (
                      <th key={pIdx} style={{ textAlign: 'center' }}>
                        P{pIdx + 1}
                      </th>
                    ))}
                    <th style={{ textAlign: 'center' }}>Day Toggle</th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: config.workingDays }, (_, dIdx) => {
                    const allDayAvail = Array.from({ length: config.periodsPerDay }, (_, pIdx) =>
                      isStaffAvailable(activeAvailStaff, dIdx, pIdx),
                    ).every(Boolean);
                    return (
                      <tr key={dIdx}>
                        <td className="font-bold">{DAYS_OF_WEEK[dIdx]}</td>
                        {Array.from({ length: config.periodsPerDay }, (_, pIdx) => {
                          const avail = isStaffAvailable(activeAvailStaff, dIdx, pIdx);
                          return (
                            <td key={pIdx} style={{ textAlign: 'center' }}>
                              <button
                                type="button"
                                className={`avail-cell ${avail ? 'avail-yes' : 'avail-no'}`}
                                onClick={() => toggleSlot(activeAvailStaff.id, dIdx, pIdx)}
                                title={avail ? 'Available — click to block' : 'Unavailable — click to allow'}
                              >
                                {avail ? '✓' : '✕'}
                              </button>
                            </td>
                          );
                        })}
                        <td style={{ textAlign: 'center' }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-xs"
                            onClick={() =>
                              setDayAvailability(activeAvailStaff.id, dIdx, !allDayAvail)
                            }
                          >
                            {allDayAvail ? 'Block Day' : 'Allow Day'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="empty-message">No staff members added yet.</p>
          )}
        </section>
      )}
    </div>
  );
}
