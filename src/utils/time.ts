import type {
  BasicConfig,
  BreakConfig,
  ClassItem,
  ClassSubjectMatrix,
  PeriodSlot,
  QuickSetupInput,
  StaffItem,
  SubjectItem,
  TimetableEntry,
  TimetableState,
} from '../types';

export const DAYS_OF_WEEK = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

export const SUBJECT_COLORS = [
  '#2563eb', // Royal Blue
  '#059669', // Emerald
  '#7c3aed', // Violet
  '#d97706', // Amber
  '#dc2626', // Rose/Red
  '#0891b2', // Cyan
  '#4f46e5', // Indigo
  '#c026d3', // Fuchsia
  '#65a30d', // Lime
  '#ea580c', // Orange
  '#0d9488', // Teal
  '#be123c', // Crimson
];

const SCHOOL_SUBJECT_PRESETS = [
  { name: 'Mathematics', code: 'MATH' },
  { name: 'English', code: 'ENG' },
  { name: 'Physics', code: 'PHY' },
  { name: 'Chemistry', code: 'CHEM' },
  { name: 'Biology', code: 'BIO' },
  { name: 'Computer Science', code: 'CS' },
  { name: 'History', code: 'HIST' },
  { name: 'Geography', code: 'GEO' },
  { name: 'Economics', code: 'ECON' },
  { name: 'Physical Education', code: 'PE' },
  { name: 'Art & Design', code: 'ART' },
  { name: 'Second Language', code: 'LANG' },
];

const COLLEGE_SUBJECT_PRESETS = [
  { name: 'Data Structures', code: 'DSA' },
  { name: 'Database Systems', code: 'DBMS' },
  { name: 'Operating Systems', code: 'OS' },
  { name: 'Computer Networks', code: 'CN' },
  { name: 'Discrete Mathematics', code: 'DM' },
  { name: 'Software Engineering', code: 'SE' },
  { name: 'Algorithms', code: 'ALG' },
  { name: 'Web Development', code: 'WEB' },
  { name: 'Machine Learning', code: 'ML' },
  { name: 'Compiler Design', code: 'CD' },
  { name: 'Digital Logic', code: 'DL' },
  { name: 'Project Lab', code: 'LAB' },
];

const STAFF_NAME_PRESETS = [
  'Dr. Arun Kumar',
  'Ms. Priya Sharma',
  'Mr. Karthik Raj',
  'Ms. Divya Nair',
  'Mr. Ramesh Babu',
  'Dr. Meena Iyer',
  'Mr. Suresh Patel',
  'Ms. Anitha Rao',
  'Mr. Vijay Menon',
  'Ms. Kavitha Das',
  'Mr. Deepak Verma',
  'Ms. Sneha Joshi',
  'Mr. Mohan Lal',
  'Ms. Rekha Singh',
  'Mr. Prakash K',
  'Ms. Lakshmi V',
];

let idCounter = 1;
export function createId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter}`;
}

export function makeShortCode(name: string, fallbackIndex = 1): string {
  const cleaned = name.trim();
  if (!cleaned) return `S${fallbackIndex}`;
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return words
      .slice(0, 4)
      .map((w) => w[0])
      .join('')
      .toUpperCase();
  }
  return cleaned.slice(0, 4).toUpperCase();
}

export function slotKey(dayIndex: number, periodIndex: number): string {
  return `${dayIndex}-${periodIndex}`;
}

export function isStaffAvailable(
  staff: StaffItem,
  dayIndex: number,
  periodIndex: number,
): boolean {
  return staff.unavailableSlots[slotKey(dayIndex, periodIndex)] !== true;
}

export function parseTimeToMinutes(time: string): number {
  const [hStr, mStr] = time.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return 9 * 60;
  return h * 60 + m;
}

export function formatMinutesToTime(totalMinutes: number): string {
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  const hours = Math.floor(normalized / 60);
  const mins = normalized % 60;
  const period = hours >= 12 ? 'PM' : 'AM';
  const h12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${h12}:${String(mins).padStart(2, '0')} ${period}`;
}

export function buildDailySchedule(config: BasicConfig): PeriodSlot[] {
  const slots: PeriodSlot[] = [];
  let cursor = parseTimeToMinutes(config.startTime || '09:00');
  const duration = Math.max(10, config.classDuration || 45);

  const breaksByAfter = new Map<number, BreakConfig[]>();
  for (const b of config.breaks) {
    if (b.afterPeriod >= 1 && b.afterPeriod < config.periodsPerDay && b.duration > 0) {
      const list = breaksByAfter.get(b.afterPeriod) ?? [];
      list.push(b);
      breaksByAfter.set(b.afterPeriod, list);
    }
  }

  for (let p = 0; p < config.periodsPerDay; p++) {
    const pStart = cursor;
    const pEnd = pStart + duration;
    slots.push({
      type: 'period',
      key: `period-${p}`,
      label: `P${p + 1}`,
      periodIndex: p,
      startTime: formatMinutesToTime(pStart),
      endTime: formatMinutesToTime(pEnd),
      duration,
    });
    cursor = pEnd;

    const breaksHere = breaksByAfter.get(p + 1);
    if (breaksHere) {
      for (const b of breaksHere) {
        const bStart = cursor;
        const bEnd = bStart + b.duration;
        slots.push({
          type: 'break',
          key: `break-${b.id}`,
          label: b.label || 'Break',
          startTime: formatMinutesToTime(bStart),
          endTime: formatMinutesToTime(bEnd),
          duration: b.duration,
        });
        cursor = bEnd;
      }
    }
  }

  return slots;
}

export function getDayEndTime(config: BasicConfig): string {
  const schedule = buildDailySchedule(config);
  if (schedule.length === 0) return config.startTime;
  return schedule[schedule.length - 1].endTime;
}

export function distributePeriodsEvenly(
  totalPeriods: number,
  subjectIds: string[],
): Record<string, number> {
  const result: Record<string, number> = {};
  if (subjectIds.length === 0) return result;
  const base = Math.floor(totalPeriods / subjectIds.length);
  const remainder = totalPeriods % subjectIds.length;
  subjectIds.forEach((subjectId, idx) => {
    result[subjectId] = base + (idx < remainder ? 1 : 0);
  });
  return result;
}

export function autoAssignStaffToSubjects(
  staff: StaffItem[],
  subjects: SubjectItem[],
  classes: ClassItem[],
): StaffItem[] {
  if (staff.length === 0 || subjects.length === 0) return staff;

  const updated = staff.map((member) => ({
    ...member,
    subjectIds: [] as string[],
    classIds: [] as string[], // allow teaching all classes for max conflict-free flexibility
  }));

  const numStaff = updated.length;
  const numSubjects = subjects.length;

  // Step 1: Ensure every subject gets at least one staff member (round-robin)
  subjects.forEach((subject, sIdx) => {
    const primaryIdx = sIdx % numStaff;
    updated[primaryIdx].subjectIds.push(subject.id);
  });

  // Step 2: If there are more staff than subjects, give spare staff subjects too
  for (let tIdx = 0; tIdx < numStaff; tIdx++) {
    if (updated[tIdx].subjectIds.length === 0) {
      const subject = subjects[tIdx % numSubjects];
      updated[tIdx].subjectIds.push(subject.id);
    }
  }

  // Step 3: If we have multiple classes and enough staff, give each subject a backup staff
  // when practical so teachers never bottleneck a single class slot.
  if (classes.length > 1 && numStaff >= 2) {
    subjects.forEach((subject, sIdx) => {
      const backupIdx = (sIdx + 1) % numStaff;
      if (
        updated[backupIdx].subjectIds.length < Math.ceil((numSubjects * 2) / numStaff) &&
        !updated[backupIdx].subjectIds.includes(subject.id)
      ) {
        updated[backupIdx].subjectIds.push(subject.id);
      }
    });
  }

  return updated;
}

export function buildStateFromQuickSetup(input: QuickSetupInput): TimetableState {
  const workingDays = Math.min(7, Math.max(1, Math.round(Number(input.workingDays) || 1)));
  const periodsPerDay = Math.min(12, Math.max(1, Math.round(Number(input.periodsPerDay) || 1)));
  const numClasses = Math.min(20, Math.max(1, Math.round(Number(input.numClasses) || 1)));
  const numSubjects = Math.min(20, Math.max(1, Math.round(Number(input.numSubjects) || 1)));
  const numStaff = Math.min(50, Math.max(1, Math.round(Number(input.numStaff) || 1)));
  const lunchAfterVal = Number(input.lunchAfterPeriod) || Math.ceil(periodsPerDay / 2);
  const lunchDurationVal = Number(input.lunchDuration) || 40;
  const classDurationVal = Number(input.classDuration) || 45;
  const totalPerWeek = workingDays * periodsPerDay;

  const breaks: BreakConfig[] = [];
  if (input.includeShortBreaks && periodsPerDay >= 4) {
    const morningAfter = Math.max(1, Math.min(Math.floor(periodsPerDay / 3) || 2, periodsPerDay - 1));
    if (!input.includeLunchBreak || morningAfter !== lunchAfterVal) {
      breaks.push({
        id: createId('brk'),
        label: 'Short Break',
        afterPeriod: morningAfter,
        duration: 10,
      });
    }
  }
  if (input.includeLunchBreak && periodsPerDay >= 3) {
    const lunchAfter = Math.max(
      1,
      Math.min(Math.round(lunchAfterVal), periodsPerDay - 1),
    );
    breaks.push({
      id: createId('brk'),
      label: 'Lunch Break',
      afterPeriod: lunchAfter,
      duration: Math.max(10, Math.round(lunchDurationVal)),
    });
  }
  if (input.includeShortBreaks && periodsPerDay >= 6) {
    const afternoonAfter = Math.min(periodsPerDay - 1, Math.floor((periodsPerDay * 3) / 4));
    if (!breaks.some((b) => b.afterPeriod === afternoonAfter)) {
      breaks.push({
        id: createId('brk'),
        label: 'Tea Break',
        afterPeriod: afternoonAfter,
        duration: 10,
      });
    }
  }
  breaks.sort((a, b) => a.afterPeriod - b.afterPeriod);

  const classes: ClassItem[] = Array.from({ length: numClasses }, (_, idx) => {
    const section = String.fromCharCode(65 + (idx % 26));
    const name =
      input.institutionType === 'College'
        ? `Batch ${section}${idx >= 26 ? idx : ''}`
        : `Class ${Math.floor(idx / 2) + 10}-${idx % 2 === 0 ? 'A' : 'B'}`;
    return {
      id: createId('cls'),
      name: numClasses <= 4 && input.institutionType === 'School' ? `Grade 10-${section}` : name,
    };
  });

  const presets =
    input.institutionType === 'College' ? COLLEGE_SUBJECT_PRESETS : SCHOOL_SUBJECT_PRESETS;
  const subjects: SubjectItem[] = Array.from({ length: numSubjects }, (_, idx) => {
    const preset = presets[idx];
    const name = preset ? preset.name : `Subject ${idx + 1}`;
    const shortCode = preset ? preset.code : `S${idx + 1}`;
    return {
      id: createId('sub'),
      name,
      shortCode,
      color: SUBJECT_COLORS[idx % SUBJECT_COLORS.length],
    };
  });

  const rawStaff: StaffItem[] = Array.from({ length: numStaff }, (_, idx) => {
    const name = STAFF_NAME_PRESETS[idx] ?? `Staff ${idx + 1}`;
    const maxPerDay =
      input.maxStaffPeriodsPerDay === ''
        ? ''
        : Math.max(1, Math.min(periodsPerDay, Math.round(input.maxStaffPeriodsPerDay)));
    const minPerDay =
      input.minStaffPeriodsPerDay === ''
        ? ''
        : Math.max(
            0,
            Math.min(
              maxPerDay === '' ? periodsPerDay : maxPerDay,
              Math.round(input.minStaffPeriodsPerDay),
            ),
          );
    return {
      id: createId('stf'),
      name,
      subjectIds: [],
      classIds: [],
      minPerDay,
      maxPerDay,
      maxPerWeek: '',
      unavailableSlots: {},
    };
  });

  const staff = autoAssignStaffToSubjects(rawStaff, subjects, classes);

  // If the user explicitly set a tight maxPerDay that makes total capacity smaller than total lessons,
  // keep their cap as-is so the scheduler accurately warns them, unless they left it blank.
  const classSubjectPeriods: ClassSubjectMatrix = {};
  const subjectIds = subjects.map((s) => s.id);
  for (const cls of classes) {
    classSubjectPeriods[cls.id] = distributePeriodsEvenly(totalPerWeek, subjectIds);
  }

  return {
    config: {
      schoolName: input.schoolName.trim() || `${input.institutionType} Timetable`,
      institutionType: input.institutionType,
      workingDays,
      periodsPerDay,
      startTime: input.startTime || '09:00',
      classDuration: Math.max(15, Math.round(classDurationVal)),
      breaks,
    },
    classes,
    subjects,
    staff,
    classSubjectPeriods,
  };
}

export function getDefaultQuickInput(): QuickSetupInput {
  return {
    schoolName: '',
    institutionType: 'School',
    workingDays: '',
    periodsPerDay: '',
    numClasses: '',
    numSubjects: '',
    numStaff: '',
    startTime: '',
    classDuration: '',
    includeLunchBreak: false,
    lunchAfterPeriod: '',
    lunchDuration: '',
    includeShortBreaks: false,
    minStaffPeriodsPerDay: '',
    maxStaffPeriodsPerDay: '',
  };
}

export function createEmptyState(): TimetableState {
  return {
    config: {
      schoolName: '',
      institutionType: 'School',
      workingDays: 5,
      periodsPerDay: 1,
      startTime: '09:00',
      classDuration: 45,
      breaks: [],
    },
    classes: [],
    subjects: [],
    staff: [],
    classSubjectPeriods: {},
  };
}

export function exportTimetableToCsv(
  state: TimetableState,
  entries: TimetableEntry[],
  mode: 'class' | 'staff',
  filterId?: string,
): void {
  const { config, classes, staff } = state;
  const schedule = buildDailySchedule(config);
  const rows: string[][] = [];

  const escapeCsv = (val: string) => {
    if (val.includes(',') || val.includes('"') || val.includes('\n')) {
      return `"${val.replace(/"/g, '""')}"`;
    }
    return val;
  };

  rows.push([config.schoolName || 'Timetable']);
  rows.push([]);

  const header = [
    mode === 'class' ? 'Class / Day' : 'Staff / Day',
    ...schedule.map((slot) =>
      slot.type === 'break'
        ? `${slot.label} (${slot.startTime} - ${slot.endTime})`
        : `${slot.label} (${slot.startTime} - ${slot.endTime})`,
    ),
  ];

  const entryMap = new Map<string, TimetableEntry>();
  for (const e of entries) {
    if (mode === 'class') {
      entryMap.set(`${e.classId}-${e.dayIndex}-${e.periodIndex}`, e);
    } else {
      entryMap.set(`${e.staffId}-${e.dayIndex}-${e.periodIndex}`, e);
    }
  }

  const targets =
    mode === 'class'
      ? classes.filter((c) => !filterId || c.id === filterId)
      : staff.filter((s) => !filterId || s.id === filterId);

  for (const target of targets) {
    rows.push([target.name]);
    rows.push(header);
    for (let d = 0; d < config.workingDays; d++) {
      const row: string[] = [DAYS_OF_WEEK[d]];
      for (const slot of schedule) {
        if (slot.type === 'break') {
          row.push(slot.label);
        } else {
          const e = entryMap.get(`${target.id}-${d}-${slot.periodIndex}`);
          if (e) {
            row.push(
              mode === 'class'
                ? `${e.subjectName} (${e.staffName})`
                : `${e.subjectName} (${e.className})`,
            );
          } else {
            row.push('Free');
          }
        }
      }
      rows.push(row);
    }
    rows.push([]);
  }

  const csvContent = rows.map((r) => r.map(escapeCsv).join(',')).join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const safeName = (config.schoolName || 'timetable').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  link.download = `${safeName}-${mode}-timetable.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function hexToSoftBg(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#eff6ff';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, 0.12)`;
}
