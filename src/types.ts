export type InstitutionType = 'School' | 'College';

export interface BreakConfig {
  id: string;
  label: string;
  afterPeriod: number; // 1-indexed period number after which break occurs
  duration: number; // minutes
}

export interface BasicConfig {
  schoolName: string;
  institutionType: InstitutionType;
  workingDays: number; // 1..7
  periodsPerDay: number; // 1..12
  startTime: string; // HH:mm
  classDuration: number; // minutes
  breaks: BreakConfig[];
}

export interface ClassItem {
  id: string;
  name: string;
}

export interface SubjectItem {
  id: string;
  name: string;
  shortCode: string;
  color: string;
}

export interface StaffItem {
  id: string;
  name: string;
  subjectIds: string[];
  classIds: string[]; // empty means can teach all classes
  minPerDay: number | '';
  maxPerDay: number | '';
  maxPerWeek: number | '';
  /** Key: `${dayIndex}-${periodIndex}` -> false if unavailable (default true) */
  unavailableSlots: Record<string, boolean>;
}

/** classId -> subjectId -> periodsPerWeek */
export type ClassSubjectMatrix = Record<string, Record<string, number>>;

export interface TimetableState {
  config: BasicConfig;
  classes: ClassItem[];
  subjects: SubjectItem[];
  staff: StaffItem[];
  classSubjectPeriods: ClassSubjectMatrix;
}

export interface TimetableEntry {
  dayIndex: number;
  day: string;
  periodIndex: number; // 0-indexed
  classId: string;
  className: string;
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  subjectColor: string;
  staffId: string;
  staffName: string;
}

export interface PeriodSlot {
  type: 'period' | 'break';
  key: string;
  label: string;
  periodIndex?: number; // 0-indexed if type === 'period'
  startTime: string;
  endTime: string;
  duration: number;
}

export interface UnscheduledLesson {
  classId: string;
  className: string;
  subjectId: string;
  subjectName: string;
  reason: string;
}

export interface ConflictReport {
  isValid: boolean;
  teacherOverlaps: string[];
  classOverlaps: string[];
  availabilityViolations: string[];
  minPerDayViolations: string[];
  maxPerDayViolations: string[];
  maxPerWeekViolations: string[];
  totalRequired: number;
  totalScheduled: number;
  unscheduledCount: number;
}

export interface StaffLoadStat {
  staffId: string;
  staffName: string;
  totalPeriods: number;
  totalFreePeriods: number;
  maxPerWeek: number | null;
  minPerDay: number | null;
  maxPerDay: number | null;
  dailyCounts: number[];
  freeDailyCounts: number[];
  minDayCount: number;
  peakDayCount: number;
  underMinDayCount: number;
}

export interface GenerateResult {
  status: 'complete' | 'partial' | 'error';
  entries: TimetableEntry[];
  unscheduled: UnscheduledLesson[];
  conflicts: ConflictReport;
  staffStats: StaffLoadStat[];
  message: string;
  suggestions: string[];
  durationMs: number;
  attempts: number;
  sameDayRepeats: number;
}

export interface QuickSetupInput {
  schoolName: string;
  institutionType: InstitutionType;
  workingDays: number | '';
  periodsPerDay: number | '';
  numClasses: number | '';
  numSubjects: number | '';
  numStaff: number | '';
  startTime: string;
  classDuration: number | '';
  includeLunchBreak: boolean;
  lunchAfterPeriod: number | '';
  lunchDuration: number | '';
  includeShortBreaks: boolean;
  minStaffPeriodsPerDay: number | '';
  maxStaffPeriodsPerDay: number | '';
}
