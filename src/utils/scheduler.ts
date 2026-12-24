import type {
  ConflictReport,
  GenerateResult,
  StaffItem,
  StaffLoadStat,
  TimetableEntry,
  TimetableState,
  UnscheduledLesson,
} from '../types';
import { DAYS_OF_WEEK, isStaffAvailable, slotKey } from './time';

interface LessonTask {
  classId: string;
  className: string;
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  subjectColor: string;
  eligibleStaffIds: string[];
  weeklySubjectCount: number;
}

interface PlacedEntry {
  lesson: LessonTask;
  dayIndex: number;
  periodIndex: number;
  staffId: string;
}

function getEligibleStaff(
  staffList: StaffItem[],
  subjectId: string,
  classId: string,
): StaffItem[] {
  return staffList.filter((member) => {
    if (!member.subjectIds.includes(subjectId)) return false;
    if (member.classIds.length > 0 && !member.classIds.includes(classId)) {
      return false;
    }
    return true;
  });
}

function shuffleInPlace<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildSuggestions(
  state: TimetableState,
  unscheduled: UnscheduledLesson[],
  totalRequired: number,
): string[] {
  const suggestions = new Set<string>();
  const { config, classes, staff, classSubjectPeriods } = state;
  const totalSlotsPerClass = config.workingDays * config.periodsPerDay;

  for (const cls of classes) {
    const row = classSubjectPeriods[cls.id] ?? {};
    const classTotal = Object.values(row).reduce((sum, n) => sum + (n || 0), 0);
    if (classTotal > totalSlotsPerClass) {
      suggestions.add(
        `"${cls.name}" requests ${classTotal} periods/week, exceeding the ${totalSlotsPerClass} available slots (${config.workingDays} days × ${config.periodsPerDay} periods). Reduce subject periods for this class.`,
      );
    }
  }

  if (classes.length > staff.length && totalRequired > config.workingDays * config.periodsPerDay * staff.length) {
    const needed = Math.ceil(totalRequired / (config.workingDays * config.periodsPerDay));
    suggestions.add(
      `Total required lessons (${totalRequired}) exceed maximum simultaneous staff capacity (${config.workingDays * config.periodsPerDay * staff.length}). Add at least ${needed - staff.length} more staff member(s) or reduce classes/periods.`,
    );
  } else if (classes.length > staff.length) {
    suggestions.add(
      `You have ${classes.length} classes but only ${staff.length} staff. Because one staff member cannot teach two classes at the same time, some slots cannot run simultaneously.`,
    );
  }

  const unassignedStaff = staff.filter((m) => m.subjectIds.length === 0);
  if (unassignedStaff.length > 0) {
    suggestions.add(
      `${unassignedStaff.map((s) => s.name).join(', ')} ${unassignedStaff.length === 1 ? 'has' : 'have'} no subjects assigned yet, so they cannot be scheduled to any period. Assign subjects to them or click "Auto-Balance Subjects & Regenerate".`,
    );
  }

  const maxCapacityPerWeek = staff.reduce((sum, member) => {
    if (member.subjectIds.length === 0) return sum;
    let avail = 0;
    for (let d = 0; d < config.workingDays; d++) {
      let dayAvail = 0;
      for (let p = 0; p < config.periodsPerDay; p++) {
        if (isStaffAvailable(member, d, p)) dayAvail++;
      }
      const capDay = member.maxPerDay === '' ? config.periodsPerDay : member.maxPerDay;
      avail += Math.min(dayAvail, capDay);
    }
    const capWeek = member.maxPerWeek === '' ? totalSlotsPerClass : member.maxPerWeek;
    return sum + Math.min(avail, capWeek);
  }, 0);

  if (maxCapacityPerWeek < totalRequired) {
    suggestions.add(
      `Combined capacity of assigned staff is ${maxCapacityPerWeek} periods/week, but ${totalRequired} lessons are required. Assign subjects to all staff, increase max periods/day or week, or add more staff.`,
    );
  }

  // Per-subject capacity bottleneck check
  if (unscheduled.length > 0) {
    for (const subject of state.subjects) {
      const subjectRequired = classes.reduce(
        (sum, cls) => sum + Math.max(0, classSubjectPeriods[cls.id]?.[subject.id] ?? 0),
        0,
      );
      if (subjectRequired === 0) continue;
      const eligible = staff.filter((m) => m.subjectIds.includes(subject.id));
      if (eligible.length === 0) continue;
      const subjCap = eligible.reduce((sum, member) => {
        let avail = 0;
        for (let d = 0; d < config.workingDays; d++) {
          let dayAvail = 0;
          for (let p = 0; p < config.periodsPerDay; p++) {
            if (isStaffAvailable(member, d, p)) dayAvail++;
          }
          const capDay = member.maxPerDay === '' ? config.periodsPerDay : member.maxPerDay;
          avail += Math.min(dayAvail, capDay);
        }
        const capWeek = member.maxPerWeek === '' ? totalSlotsPerClass : member.maxPerWeek;
        return sum + Math.min(avail, capWeek);
      }, 0);
      if (subjCap < subjectRequired) {
        suggestions.add(
          `"${subject.name}" requires ${subjectRequired} periods/week, but its ${eligible.length} assigned staff member(s) can teach at most ${subjCap}/week. Assign another staff member to "${subject.name}".`,
        );
      }
    }
  }

  // Check minPerDay feasibility (total minimums cannot exceed total required lessons)
  const totalMinPerDay = staff.reduce(
    (sum, member) => sum + (member.minPerDay === '' ? 0 : Math.max(0, member.minPerDay)),
    0,
  );
  const totalMinPerWeek = totalMinPerDay * config.workingDays;
  if (totalMinPerWeek > totalRequired) {
    const minVal = staff.find((s) => s.minPerDay !== '' && s.minPerDay > 0)?.minPerDay;
    const avgClassPeriodsPerDay = Math.round(totalRequired / config.workingDays);
    const maxStaffForMin =
      minVal && typeof minVal === 'number'
        ? Math.floor(avgClassPeriodsPerDay / minVal)
        : Math.max(1, staff.length - 1);
    suggestions.add(
      `Combined daily minimum across all staff is ${totalMinPerDay}/day (${totalMinPerWeek}/week), exceeding the ${totalRequired} total lessons scheduled. Lower Min Periods / Day or reduce staff count to around ${Math.max(1, maxStaffForMin)}.`,
    );
  }

  const missingSubjectStaff = new Set<string>();
  for (const u of unscheduled) {
    if (u.reason.includes('No staff assigned')) {
      missingSubjectStaff.add(u.subjectName);
    }
  }
  if (missingSubjectStaff.size > 0) {
    suggestions.add(
      `Assign at least one staff member to: ${Array.from(missingSubjectStaff).join(', ')}.`,
    );
  }

  if (suggestions.size === 0 && unscheduled.length > 0) {
    suggestions.add(
      `Try allowing more than one staff member per subject, relaxing teacher class restrictions, or increasing staff availability/daily limits.`,
    );
  }

  return Array.from(suggestions);
}

export function verifyTimetable(
  state: TimetableState,
  entries: TimetableEntry[],
  totalRequired: number,
): { conflicts: ConflictReport; staffStats: StaffLoadStat[]; sameDayRepeats: number } {
  const { config, staff } = state;
  const staffMap = new Map(staff.map((s) => [s.id, s]));

  const teacherSlotSeen = new Map<string, TimetableEntry>();
  const classSlotSeen = new Map<string, TimetableEntry>();
  const teacherOverlaps: string[] = [];
  const classOverlaps: string[] = [];
  const availabilityViolations: string[] = [];
  const minPerDayViolations: string[] = [];
  const maxPerDayViolations: string[] = [];
  const maxPerWeekViolations: string[] = [];

  const staffDailyCounts = new Map<string, number[]>();
  const staffWeeklyCounts = new Map<string, number>();
  const classSubjectDayCounts = new Map<string, number>();

  for (const member of staff) {
    staffDailyCounts.set(member.id, Array(config.workingDays).fill(0));
    staffWeeklyCounts.set(member.id, 0);
  }

  for (const entry of entries) {
    const tKey = `${entry.staffId}:${entry.dayIndex}:${entry.periodIndex}`;
    const cKey = `${entry.classId}:${entry.dayIndex}:${entry.periodIndex}`;

    const existingTeacher = teacherSlotSeen.get(tKey);
    if (existingTeacher) {
      teacherOverlaps.push(
        `${entry.staffName} double-booked on ${entry.day} P${entry.periodIndex + 1} (${existingTeacher.className} & ${entry.className})`,
      );
    } else {
      teacherSlotSeen.set(tKey, entry);
    }

    const existingClass = classSlotSeen.get(cKey);
    if (existingClass) {
      classOverlaps.push(
        `${entry.className} double-booked on ${entry.day} P${entry.periodIndex + 1} (${existingClass.subjectName} & ${entry.subjectName})`,
      );
    } else {
      classSlotSeen.set(cKey, entry);
    }

    const staffMember = staffMap.get(entry.staffId);
    if (staffMember) {
      if (!isStaffAvailable(staffMember, entry.dayIndex, entry.periodIndex)) {
        availabilityViolations.push(
          `${entry.staffName} scheduled on unavailable slot ${entry.day} P${entry.periodIndex + 1}`,
        );
      }
      const dailyArr = staffDailyCounts.get(entry.staffId);
      if (dailyArr && entry.dayIndex < dailyArr.length) {
        dailyArr[entry.dayIndex] += 1;
      }
      staffWeeklyCounts.set(entry.staffId, (staffWeeklyCounts.get(entry.staffId) ?? 0) + 1);
    }

    const csdKey = `${entry.classId}:${entry.subjectId}:${entry.dayIndex}`;
    classSubjectDayCounts.set(csdKey, (classSubjectDayCounts.get(csdKey) ?? 0) + 1);
  }

  const staffStats: StaffLoadStat[] = staff.map((member) => {
    const dailyCounts = staffDailyCounts.get(member.id) ?? Array(config.workingDays).fill(0);
    const freeDailyCounts = dailyCounts.map((count) => Math.max(0, config.periodsPerDay - count));
    const totalPeriods = staffWeeklyCounts.get(member.id) ?? 0;
    const totalFreePeriods = Math.max(0, config.workingDays * config.periodsPerDay - totalPeriods);
    const peakDayCount = dailyCounts.length > 0 ? Math.max(...dailyCounts) : 0;
    const minDayCount = dailyCounts.length > 0 ? Math.min(...dailyCounts) : 0;
    let underMinDayCount = 0;

    if (member.minPerDay !== '' && member.minPerDay > 0) {
      dailyCounts.forEach((count, dIdx) => {
        if (count < (member.minPerDay as number)) {
          underMinDayCount += 1;
          minPerDayViolations.push(
            `${member.name} has ${count} period(s) on ${DAYS_OF_WEEK[dIdx]} (min: ${member.minPerDay})`,
          );
        }
      });
    }
    if (member.maxPerDay !== '') {
      dailyCounts.forEach((count, dIdx) => {
        if (count > (member.maxPerDay as number)) {
          maxPerDayViolations.push(
            `${member.name} has ${count} periods on ${DAYS_OF_WEEK[dIdx]} (limit: ${member.maxPerDay})`,
          );
        }
      });
    }
    if (member.maxPerWeek !== '' && totalPeriods > member.maxPerWeek) {
      maxPerWeekViolations.push(
        `${member.name} has ${totalPeriods} periods/week (limit: ${member.maxPerWeek})`,
      );
    }

    return {
      staffId: member.id,
      staffName: member.name,
      totalPeriods,
      totalFreePeriods,
      maxPerWeek: member.maxPerWeek === '' ? null : member.maxPerWeek,
      minPerDay: member.minPerDay === '' ? null : member.minPerDay,
      maxPerDay: member.maxPerDay === '' ? null : member.maxPerDay,
      dailyCounts,
      freeDailyCounts,
      minDayCount,
      peakDayCount,
      underMinDayCount,
    };
  });

  let sameDayRepeats = 0;
  for (const count of classSubjectDayCounts.values()) {
    if (count > 1) sameDayRepeats += count - 1;
  }

  const unscheduledCount = Math.max(0, totalRequired - entries.length);
  const isValid =
    teacherOverlaps.length === 0 &&
    classOverlaps.length === 0 &&
    availabilityViolations.length === 0 &&
    maxPerDayViolations.length === 0 &&
    maxPerWeekViolations.length === 0;

  return {
    conflicts: {
      isValid,
      teacherOverlaps,
      classOverlaps,
      availabilityViolations,
      minPerDayViolations,
      maxPerDayViolations,
      maxPerWeekViolations,
      totalRequired,
      totalScheduled: entries.length,
      unscheduledCount,
    },
    staffStats,
    sameDayRepeats,
  };
}

class ScheduleBoard {
  workingDays: number;
  periodsPerDay: number;
  staffMap: Map<string, StaffItem>;
  /** classId -> day -> period -> PlacedEntry | null */
  classGrid = new Map<string, (PlacedEntry | null)[][]>();
  /** staffId -> day -> period -> PlacedEntry | null */
  staffGrid = new Map<string, (PlacedEntry | null)[][]>();
  staffDayCount = new Map<string, number[]>();
  staffWeekCount = new Map<string, number>();
  classDayCount = new Map<string, number[]>();
  classSubjectDayCount = new Map<string, number>();
  entries: PlacedEntry[] = [];

  constructor(state: TimetableState) {
    this.workingDays = state.config.workingDays;
    this.periodsPerDay = state.config.periodsPerDay;
    this.staffMap = new Map(state.staff.map((s) => [s.id, s]));

    for (const cls of state.classes) {
      this.classGrid.set(
        cls.id,
        Array.from({ length: this.workingDays }, () => Array(this.periodsPerDay).fill(null)),
      );
      this.classDayCount.set(cls.id, Array(this.workingDays).fill(0));
    }

    for (const member of state.staff) {
      this.staffGrid.set(
        member.id,
        Array.from({ length: this.workingDays }, () => Array(this.periodsPerDay).fill(null)),
      );
      this.staffDayCount.set(member.id, Array(this.workingDays).fill(0));
      this.staffWeekCount.set(member.id, 0);
    }
  }

  canAssignStaff(staffId: string, dayIndex: number, periodIndex: number): boolean {
    const member = this.staffMap.get(staffId);
    if (!member) return false;
    if (member.unavailableSlots[slotKey(dayIndex, periodIndex)] === true) return false;
    const sGrid = this.staffGrid.get(staffId);
    if (!sGrid || sGrid[dayIndex][periodIndex] !== null) return false;

    const dCount = this.staffDayCount.get(staffId)![dayIndex];
    if (member.maxPerDay !== '' && dCount >= member.maxPerDay) return false;

    const wCount = this.staffWeekCount.get(staffId)!;
    if (member.maxPerWeek !== '' && wCount >= member.maxPerWeek) return false;

    return true;
  }

  isClassFree(classId: string, dayIndex: number, periodIndex: number): boolean {
    return this.classGrid.get(classId)?.[dayIndex]?.[periodIndex] === null;
  }

  place(lesson: LessonTask, dayIndex: number, periodIndex: number, staffId: string): PlacedEntry {
    if (!this.isClassFree(lesson.classId, dayIndex, periodIndex)) {
      throw new Error(
        `Invariant violation: class ${lesson.className} already busy at d=${dayIndex} p=${periodIndex}`,
      );
    }
    if (!this.canAssignStaff(staffId, dayIndex, periodIndex)) {
      throw new Error(
        `Invariant violation: staff ${staffId} cannot be assigned at d=${dayIndex} p=${periodIndex}`,
      );
    }
    const entry: PlacedEntry = { lesson, dayIndex, periodIndex, staffId };
    this.classGrid.get(lesson.classId)![dayIndex][periodIndex] = entry;
    this.staffGrid.get(staffId)![dayIndex][periodIndex] = entry;
    this.staffDayCount.get(staffId)![dayIndex] += 1;
    this.staffWeekCount.set(staffId, this.staffWeekCount.get(staffId)! + 1);
    this.classDayCount.get(lesson.classId)![dayIndex] += 1;
    const csdKey = `${lesson.classId}:${lesson.subjectId}:${dayIndex}`;
    this.classSubjectDayCount.set(csdKey, (this.classSubjectDayCount.get(csdKey) ?? 0) + 1);
    this.entries.push(entry);
    return entry;
  }

  remove(entry: PlacedEntry): void {
    const { lesson, dayIndex, periodIndex, staffId } = entry;
    const idx = this.entries.indexOf(entry);
    if (idx === -1) {
      throw new Error(
        `Invariant violation: attempted to remove stale entry ${lesson.className} d=${dayIndex} p=${periodIndex}`,
      );
    }
    this.entries.splice(idx, 1);
    this.classGrid.get(lesson.classId)![dayIndex][periodIndex] = null;
    this.staffGrid.get(staffId)![dayIndex][periodIndex] = null;
    this.staffDayCount.get(staffId)![dayIndex] -= 1;
    this.staffWeekCount.set(staffId, this.staffWeekCount.get(staffId)! - 1);
    this.classDayCount.get(lesson.classId)![dayIndex] -= 1;
    const csdKey = `${lesson.classId}:${lesson.subjectId}:${dayIndex}`;
    this.classSubjectDayCount.set(csdKey, Math.max(0, (this.classSubjectDayCount.get(csdKey) ?? 1) - 1));
  }

  getSubjectCountOnDay(classId: string, subjectId: string, dayIndex: number): number {
    return this.classSubjectDayCount.get(`${classId}:${subjectId}:${dayIndex}`) ?? 0;
  }

  hasAdjacentSameSubject(
    classId: string,
    subjectId: string,
    dayIndex: number,
    periodIndex: number,
  ): boolean {
    const row = this.classGrid.get(classId)?.[dayIndex];
    if (!row) return false;
    const prev = periodIndex > 0 ? row[periodIndex - 1] : null;
    const next = periodIndex < this.periodsPerDay - 1 ? row[periodIndex + 1] : null;
    return prev?.lesson.subjectId === subjectId || next?.lesson.subjectId === subjectId;
  }

  scoreCandidate(
    lesson: LessonTask,
    dayIndex: number,
    periodIndex: number,
    staffId: string,
    strictNoSameDay: boolean,
  ): number {
    const sameDayCount = this.getSubjectCountOnDay(lesson.classId, lesson.subjectId, dayIndex);
    const idealMaxPerDay = Math.ceil(lesson.weeklySubjectCount / this.workingDays);
    const adjacent = this.hasAdjacentSameSubject(
      lesson.classId,
      lesson.subjectId,
      dayIndex,
      periodIndex,
    );
    const classLoadToday = this.classDayCount.get(lesson.classId)![dayIndex];
    const staffWeekLoad = this.staffWeekCount.get(staffId)!;
    const staffDayLoad = this.staffDayCount.get(staffId)![dayIndex];

    let score = 0;
    // Strongly prefer spreading subjects across different days
    if (strictNoSameDay && sameDayCount >= idealMaxPerDay) {
      score += 500 * (sameDayCount - idealMaxPerDay + 1);
    } else {
      score += 120 * sameDayCount;
    }
    // Avoid back-to-back identical periods on the same day
    if (adjacent) score += 60;
    // Balance total periods per day for each class
    score += classLoadToday * 14;
    // Prefer filling earlier periods gently (reduces random gaps when week isn't full)
    score += periodIndex * 1.5;
    // Balance workload across eligible staff fairly & prioritize hitting minPerDay
    const member = this.staffMap.get(staffId);
    if (member && member.minPerDay !== '' && staffDayLoad < member.minPerDay) {
      score -= 220;
    }
    score += staffWeekLoad * 6 + staffDayLoad * 10;
    // Small random tie-breaker so Regenerate produces diverse valid timetables
    score += Math.random() * 4;
    return score;
  }

  tryGreedyWithRepair(lessons: LessonTask[], strictSpread: boolean): LessonTask[] {
    const unplaced: LessonTask[] = [];

    // Order: most-constrained first (fewest eligible staff, then highest weekly count)
    const ordered = [...lessons].sort((a, b) => {
      if (a.eligibleStaffIds.length !== b.eligibleStaffIds.length) {
        return a.eligibleStaffIds.length - b.eligibleStaffIds.length;
      }
      if (a.weeklySubjectCount !== b.weeklySubjectCount) {
        return b.weeklySubjectCount - a.weeklySubjectCount;
      }
      return Math.random() - 0.5;
    });

    for (const lesson of ordered) {
      let best: { day: number; period: number; staffId: string; score: number } | null = null;

      for (let d = 0; d < this.workingDays; d++) {
        for (let p = 0; p < this.periodsPerDay; p++) {
          if (!this.isClassFree(lesson.classId, d, p)) continue;
          for (const staffId of lesson.eligibleStaffIds) {
            if (!this.canAssignStaff(staffId, d, p)) continue;
            const score = this.scoreCandidate(lesson, d, p, staffId, strictSpread);
            if (!best || score < best.score) {
              best = { day: d, period: p, staffId, score };
            }
          }
        }
      }

      if (best) {
        this.place(lesson, best.day, best.period, best.staffId);
      } else {
        unplaced.push(lesson);
      }
    }

    // Repair pass: for each unplaced lesson, try single-move ejection/relocation
    // (find an empty slot for the class where a blocking teacher can move elsewhere,
    // OR find a free teacher slot where the class's existing lesson can move elsewhere)
    let improved = true;
    let repairRounds = 0;
    while (improved && unplaced.length > 0 && repairRounds < 15) {
      improved = false;
      repairRounds += 1;

      for (let uIdx = unplaced.length - 1; uIdx >= 0; uIdx--) {
        const lesson = unplaced[uIdx];
        let fixed = false;

        // Strategy A: Class has a free slot (d, p), try moving the lesson blocking each eligible teacher
        const freeClassSlots: [number, number][] = [];
        for (let d = 0; d < this.workingDays; d++) {
          for (let p = 0; p < this.periodsPerDay; p++) {
            if (this.isClassFree(lesson.classId, d, p)) {
              freeClassSlots.push([d, p]);
            }
          }
        }
        shuffleInPlace(freeClassSlots);

        for (const [d, p] of freeClassSlots) {
          if (fixed) break;
          for (const staffId of lesson.eligibleStaffIds) {
            const member = this.staffMap.get(staffId);
            if (!member || member.unavailableSlots[slotKey(d, p)] === true) continue;

            // Direct placement (in case earlier swap freed this slot)
            if (this.canAssignStaff(staffId, d, p)) {
              this.place(lesson, d, p, staffId);
              fixed = true;
              break;
            }

            // Try relocating the blocking entry on this staff member at (d, p)
            const blocker = this.staffGrid.get(staffId)?.[d]?.[p];
            if (blocker) {
              this.remove(blocker);
              if (this.canAssignStaff(staffId, d, p)) {
                // Place the incoming lesson FIRST so blocker cannot steal (d, p) back
                const placedIncoming = this.place(lesson, d, p, staffId);
                const relocated = this.findAndPlaceSingle(blocker.lesson, false);
                if (relocated) {
                  fixed = true;
                  break;
                }
                this.remove(placedIncoming);
              }
              // Restore blocker if relocation failed
              this.place(blocker.lesson, blocker.dayIndex, blocker.periodIndex, blocker.staffId);
            }
          }
        }

        // Strategy B: Teacher is free at (d, p), move the existing lesson occupying lesson.classId at (d, p)
        if (!fixed) {
          const slots: [number, number][] = [];
          for (let d = 0; d < this.workingDays; d++) {
            for (let p = 0; p < this.periodsPerDay; p++) {
              slots.push([d, p]);
            }
          }
          shuffleInPlace(slots);

          for (const [d, p] of slots) {
            if (fixed) break;
            const existing = this.classGrid.get(lesson.classId)?.[d]?.[p];
            if (!existing) continue;

            // Temporarily remove existing lesson to free the class slot
            this.remove(existing);
            const freeStaff = lesson.eligibleStaffIds.find((sid) =>
              this.canAssignStaff(sid, d, p),
            );
            if (freeStaff) {
              const justPlaced = this.place(lesson, d, p, freeStaff);
              // Try re-placing the displaced lesson
              const replaced = this.findAndPlaceSingle(existing.lesson, false);
              if (replaced) {
                fixed = true;
                break;
              }
              // Undo if displaced lesson couldn't move
              this.remove(justPlaced);
            }
            // Restore original
            this.place(existing.lesson, existing.dayIndex, existing.periodIndex, existing.staffId);
          }
        }

        // Strategy C: For a blocking teacher who hit maxPerDay on day d, try moving one of their
        // lessons on day d to another day where they are under maxPerDay
        if (!fixed) {
          for (const [d, p] of freeClassSlots) {
            if (fixed) break;
            for (const staffId of lesson.eligibleStaffIds) {
              const member = this.staffMap.get(staffId);
              if (!member || member.unavailableSlots[slotKey(d, p)] === true) continue;
              if (this.staffGrid.get(staffId)?.[d]?.[p] !== null) continue;
              if (
                member.maxPerDay !== '' &&
                this.staffDayCount.get(staffId)![d] >= member.maxPerDay
              ) {
                // Find one of staff's entries on day d that can be moved to another day/teacher
                for (let op = 0; op < this.periodsPerDay; op++) {
                  const other = this.staffGrid.get(staffId)?.[d]?.[op];
                  if (!other) continue;
                  this.remove(other);
                  if (this.canAssignStaff(staffId, d, p)) {
                    // Place incoming FIRST so `other` cannot re-take (d, p) or the freed daily slot
                    const placedIncoming = this.place(lesson, d, p, staffId);
                    if (this.findAndPlaceSingle(other.lesson, false)) {
                      fixed = true;
                      break;
                    }
                    this.remove(placedIncoming);
                  }
                  this.place(other.lesson, other.dayIndex, other.periodIndex, other.staffId);
                }
              }
              if (fixed) break;
            }
          }
        }

        if (fixed) {
          unplaced.splice(uIdx, 1);
          improved = true;
        }
      }
    }

    return unplaced;
  }

  private findAndPlaceSingle(lesson: LessonTask, strictSpread: boolean): boolean {
    let best: { day: number; period: number; staffId: string; score: number } | null = null;
    for (let d = 0; d < this.workingDays; d++) {
      for (let p = 0; p < this.periodsPerDay; p++) {
        if (!this.isClassFree(lesson.classId, d, p)) continue;
        for (const staffId of lesson.eligibleStaffIds) {
          if (!this.canAssignStaff(staffId, d, p)) continue;
          const score = this.scoreCandidate(lesson, d, p, staffId, strictSpread);
          if (!best || score < best.score) {
            best = { day: d, period: p, staffId, score };
          }
        }
      }
    }
    if (best) {
      this.place(lesson, best.day, best.period, best.staffId);
      return true;
    }
    return false;
  }

  /** Count total periods missing across all staff/days below minPerDay */
  getTotalMinDeficit(): number {
    let deficit = 0;
    for (const [staffId, member] of this.staffMap.entries()) {
      if (member.minPerDay === '' || member.minPerDay <= 0) continue;
      const counts = this.staffDayCount.get(staffId)!;
      for (let d = 0; d < this.workingDays; d++) {
        if (counts[d] < member.minPerDay) {
          deficit += member.minPerDay - counts[d];
        }
      }
    }
    return deficit;
  }

  /** Reassign lessons on the same day so under-min staff absorb periods from above-min donors */
  rebalanceMinPerDay(): void {
    const canDonate = (staffId: string, dayIndex: number): boolean => {
      const m = this.staffMap.get(staffId);
      if (!m) return false;
      const min = m.minPerDay === '' ? 0 : m.minPerDay;
      return this.staffDayCount.get(staffId)![dayIndex] > min;
    };

    const getSurplus = (staffId: string, dayIndex: number): number => {
      const m = this.staffMap.get(staffId);
      if (!m) return 0;
      const min = m.minPerDay === '' ? 0 : m.minPerDay;
      return this.staffDayCount.get(staffId)![dayIndex] - min;
    };

    for (let round = 0; round < 30; round++) {
      let movedAny = false;

      for (const [targetId, target] of this.staffMap.entries()) {
        if (target.minPerDay === '' || target.minPerDay <= 0) continue;
        const targetCounts = this.staffDayCount.get(targetId)!;

        for (let d = 0; d < this.workingDays; d++) {
          while (targetCounts[d] < target.minPerDay) {
            let filled = false;

            // Step 1: Direct transfer — find a lesson on day `d` eligible for targetId taught by a donor
            const donorCandidates = this.entries
              .filter(
                (e) =>
                  e.dayIndex === d &&
                  e.staffId !== targetId &&
                  e.lesson.eligibleStaffIds.includes(targetId) &&
                  canDonate(e.staffId, d) &&
                  this.canAssignStaff(targetId, d, e.periodIndex),
              )
              .sort((a, b) => getSurplus(b.staffId, d) - getSurplus(a.staffId, d));

            if (donorCandidates.length > 0) {
              const pick = donorCandidates[0];
              this.remove(pick);
              this.place(pick.lesson, pick.dayIndex, pick.periodIndex, targetId);
              filled = true;
              movedAny = true;
            }

            // Step 2: 2-hop transfer on day `d`: donor -> relay -> target
            if (!filled) {
              const targetLessons = this.entries.filter(
                (e) =>
                  e.dayIndex === d &&
                  e.staffId !== targetId &&
                  e.lesson.eligibleStaffIds.includes(targetId) &&
                  this.canAssignStaff(targetId, d, e.periodIndex),
              );

              for (const midEntry of targetLessons) {
                const relayId = midEntry.staffId;
                // Find a donor lesson on day `d` that relayId can take at midEntry's freed load
                const donorEntry = this.entries.find(
                  (e) =>
                    e.dayIndex === d &&
                    e.staffId !== relayId &&
                    e.staffId !== targetId &&
                    e.lesson.eligibleStaffIds.includes(relayId) &&
                    canDonate(e.staffId, d) &&
                    this.staffGrid.get(relayId)?.[d]?.[e.periodIndex] === null &&
                    this.staffMap.get(relayId)?.unavailableSlots[slotKey(d, e.periodIndex)] !== true,
                );
                if (!donorEntry) continue;

                // Perform 2-hop reassignment safely
                const midLesson = midEntry.lesson;
                const midPeriod = midEntry.periodIndex;
                const donorLesson = donorEntry.lesson;
                const donorPeriod = donorEntry.periodIndex;
                const donorId = donorEntry.staffId;

                this.remove(midEntry);
                this.remove(donorEntry);
                if (
                  this.canAssignStaff(targetId, d, midPeriod) &&
                  this.canAssignStaff(relayId, d, donorPeriod)
                ) {
                  this.place(midLesson, d, midPeriod, targetId);
                  this.place(donorLesson, d, donorPeriod, relayId);
                  filled = true;
                  movedAny = true;
                  break;
                }
                this.place(midLesson, d, midPeriod, relayId);
                this.place(donorLesson, d, donorPeriod, donorId);
              }
            }

            // Step 3: Cross-day swap of targetId's lesson on an above-min day `d2`? (Optional swap with another staff)
            if (!filled) break;
          }
        }
      }

      if (!movedAny) break;
    }
  }

  /** Smooth pass: reduce same-day subject duplicates via safe zero-overlap swaps inside each class */
  optimizeSpread(): void {
    const passes = 3;
    for (let pass = 0; pass < passes; pass++) {
      let swaps = 0;
      for (const [classId, grid] of this.classGrid.entries()) {
        for (let d = 0; d < this.workingDays; d++) {
          for (let p = 0; p < this.periodsPerDay; p++) {
            let a = grid[d][p];
            if (!a) continue;
            const ideal = Math.ceil(a.lesson.weeklySubjectCount / this.workingDays);
            const countA = this.getSubjectCountOnDay(classId, a.lesson.subjectId, d);
            const adjA = this.hasAdjacentSameSubject(classId, a.lesson.subjectId, d, p);
            if (countA <= ideal && !adjA) continue;

            // Try swapping (d, p) with another day (d2, p2) in the same class
            let swapped = false;
            for (let d2 = 0; d2 < this.workingDays && !swapped; d2++) {
              if (d2 === d) continue;
              for (let p2 = 0; p2 < this.periodsPerDay && !swapped; p2++) {
                const b = grid[d2][p2];
                if (!b || b.lesson.subjectId === a.lesson.subjectId) continue;

                // Protect minPerDay when swapping different staff across days
                if (a.staffId !== b.staffId) {
                  const ma = this.staffMap.get(a.staffId);
                  const mb = this.staffMap.get(b.staffId);
                  if (
                    ma &&
                    ma.minPerDay !== '' &&
                    this.staffDayCount.get(a.staffId)![d] - 1 < ma.minPerDay
                  ) {
                    continue;
                  }
                  if (
                    mb &&
                    mb.minPerDay !== '' &&
                    this.staffDayCount.get(b.staffId)![d2] - 1 < mb.minPerDay
                  ) {
                    continue;
                  }
                }

                const countAinD2 = this.getSubjectCountOnDay(classId, a.lesson.subjectId, d2);
                const countBinD = this.getSubjectCountOnDay(classId, b.lesson.subjectId, d);
                const countBinD2 = this.getSubjectCountOnDay(classId, b.lesson.subjectId, d2);

                const beforeDup =
                  Math.max(0, countA - ideal) +
                  Math.max(0, countBinD2 - Math.ceil(b.lesson.weeklySubjectCount / this.workingDays));
                const afterDup =
                  Math.max(0, countA - 1 - ideal) +
                  Math.max(0, countAinD2 + 1 - ideal) +
                  Math.max(0, countBinD + 1 - Math.ceil(b.lesson.weeklySubjectCount / this.workingDays)) +
                  Math.max(0, countBinD2 - 1 - Math.ceil(b.lesson.weeklySubjectCount / this.workingDays));

                if (afterDup > beforeDup) continue;
                if (afterDup === beforeDup && !adjA) continue;

                // Try moving a -> (d2, p2) and b -> (d, p)
                this.remove(a);
                this.remove(b);

                const canA = this.canAssignStaff(a.staffId, d2, p2);
                const canB = this.canAssignStaff(b.staffId, d, p);
                if (canA && canB) {
                  this.place(a.lesson, d2, p2, a.staffId);
                  this.place(b.lesson, d, p, b.staffId);
                  swaps += 1;
                  swapped = true;
                } else {
                  // Revert and update `a` reference to the newly placed entry
                  a = this.place(a.lesson, a.dayIndex, a.periodIndex, a.staffId);
                  this.place(b.lesson, b.dayIndex, b.periodIndex, b.staffId);
                }
              }
            }
          }
        }
      }
      if (swaps === 0) break;
    }
  }
}

export function generateTimetable(state: TimetableState): GenerateResult {
  const startMs = performance.now();
  const { config, classes, subjects, staff, classSubjectPeriods } = state;

  const emptyConflicts = (totalRequired: number): ConflictReport => ({
    isValid: true,
    teacherOverlaps: [],
    classOverlaps: [],
    availabilityViolations: [],
    minPerDayViolations: [],
    maxPerDayViolations: [],
    maxPerWeekViolations: [],
    totalRequired,
    totalScheduled: 0,
    unscheduledCount: totalRequired,
  });

  // Basic validation
  if (config.workingDays < 1 || config.periodsPerDay < 1) {
    return {
      status: 'error',
      entries: [],
      unscheduled: [],
      conflicts: emptyConflicts(0),
      staffStats: [],
      message: 'Working days and periods per day must be at least 1.',
      suggestions: ['Set Working Days (1–7) and Periods / Day (1–12).'],
      durationMs: performance.now() - startMs,
      attempts: 0,
      sameDayRepeats: 0,
    };
  }
  if (classes.length === 0 || subjects.length === 0 || staff.length === 0) {
    return {
      status: 'error',
      entries: [],
      unscheduled: [],
      conflicts: emptyConflicts(0),
      staffStats: [],
      message: 'Please add at least one class, one subject, and one staff member.',
      suggestions: ['Use Quick Setup to auto-create classes, subjects, and staff from counts.'],
      durationMs: performance.now() - startMs,
      attempts: 0,
      sameDayRepeats: 0,
    };
  }

  // Build lesson tasks
  const lessons: LessonTask[] = [];
  const impossibleUnscheduled: UnscheduledLesson[] = [];
  let totalRequired = 0;

  for (const cls of classes) {
    const row = classSubjectPeriods[cls.id] ?? {};
    for (const subject of subjects) {
      const count = Math.max(0, Math.round(row[subject.id] ?? 0));
      if (count === 0) continue;

      const eligible = getEligibleStaff(staff, subject.id, cls.id);
      totalRequired += count;

      if (eligible.length === 0) {
        for (let i = 0; i < count; i++) {
          impossibleUnscheduled.push({
            classId: cls.id,
            className: cls.name,
            subjectId: subject.id,
            subjectName: subject.name,
            reason: 'No staff assigned to teach this subject for this class.',
          });
        }
        continue;
      }

      const eligibleIds = eligible.map((s) => s.id);
      for (let i = 0; i < count; i++) {
        lessons.push({
          classId: cls.id,
          className: cls.name,
          subjectId: subject.id,
          subjectName: subject.name,
          subjectCode: subject.shortCode,
          subjectColor: subject.color,
          eligibleStaffIds: eligibleIds,
          weeklySubjectCount: count,
        });
      }
    }
  }

  if (totalRequired === 0) {
    return {
      status: 'error',
      entries: [],
      unscheduled: [],
      conflicts: emptyConflicts(0),
      staffStats: [],
      message: 'No subject periods are configured yet.',
      suggestions: [
        'Use Quick Setup or click "Auto-Balance All Classes" in the Subject Periods Matrix.',
      ],
      durationMs: performance.now() - startMs,
      attempts: 0,
      sameDayRepeats: 0,
    };
  }

  // Multi-restart heuristic + repair solver
  const MAX_RESTARTS = 28;
  let bestBoard: ScheduleBoard | null = null;
  let bestUnplaced: LessonTask[] = lessons;
  let bestMinDeficit = Infinity;
  let bestSameDayRepeats = Infinity;
  let attempts = 0;

  for (let attempt = 0; attempt < MAX_RESTARTS; attempt++) {
    attempts += 1;
    const board = new ScheduleBoard(state);
    const strictSpread = attempt < 18;
    const unplaced = board.tryGreedyWithRepair(lessons, strictSpread);

    board.rebalanceMinPerDay();
    if (unplaced.length === 0) {
      board.optimizeSpread();
      board.rebalanceMinPerDay();
    }

    const minDeficit = board.getTotalMinDeficit();
    let repeats = 0;
    for (const count of board.classSubjectDayCount.values()) {
      if (count > 1) repeats += count - 1;
    }

    const isBetter =
      !bestBoard ||
      unplaced.length < bestUnplaced.length ||
      (unplaced.length === bestUnplaced.length && minDeficit < bestMinDeficit) ||
      (unplaced.length === bestUnplaced.length &&
        minDeficit === bestMinDeficit &&
        repeats < bestSameDayRepeats);

    if (isBetter) {
      bestBoard = board;
      bestUnplaced = unplaced;
      bestMinDeficit = minDeficit;
      bestSameDayRepeats = repeats;
    }

    // Stop early once we have a complete conflict-free schedule with 0 min deficit & great spread
    if (
      bestUnplaced.length === 0 &&
      bestMinDeficit === 0 &&
      (bestSameDayRepeats === 0 || attempt >= 8)
    ) {
      break;
    }
  }

  // Convert best board to TimetableEntry[]
  const entries: TimetableEntry[] = (bestBoard?.entries ?? [])
    .map((p) => {
      const staffMember = bestBoard!.staffMap.get(p.staffId)!;
      return {
        dayIndex: p.dayIndex,
        day: DAYS_OF_WEEK[p.dayIndex],
        periodIndex: p.periodIndex,
        classId: p.lesson.classId,
        className: p.lesson.className,
        subjectId: p.lesson.subjectId,
        subjectName: p.lesson.subjectName,
        subjectCode: p.lesson.subjectCode,
        subjectColor: p.lesson.subjectColor,
        staffId: staffMember.id,
        staffName: staffMember.name,
      };
    })
    .sort((a, b) => {
      if (a.dayIndex !== b.dayIndex) return a.dayIndex - b.dayIndex;
      if (a.periodIndex !== b.periodIndex) return a.periodIndex - b.periodIndex;
      return a.className.localeCompare(b.className);
    });

  const unscheduled: UnscheduledLesson[] = [
    ...impossibleUnscheduled,
    ...bestUnplaced.map((lesson) => ({
      classId: lesson.classId,
      className: lesson.className,
      subjectId: lesson.subjectId,
      subjectName: lesson.subjectName,
      reason: 'No conflict-free slot available under current staff/limit constraints.',
    })),
  ];

  const { conflicts, staffStats, sameDayRepeats } = verifyTimetable(
    state,
    entries,
    totalRequired,
  );
  const suggestions = buildSuggestions(state, unscheduled, totalRequired);
  const durationMs = performance.now() - startMs;

  const hasMinWarnings = conflicts.minPerDayViolations.length > 0;
  if (hasMinWarnings) {
    suggestions.push(
      `${conflicts.minPerDayViolations.length} staff-day(s) fell below the minimum periods/day target. Consider reducing staff count or lowering Min Periods / Day so every teacher reaches their minimum.`,
    );
  }

  if (unscheduled.length === 0 && conflicts.isValid && !hasMinWarnings) {
    return {
      status: 'complete',
      entries,
      unscheduled: [],
      conflicts,
      staffStats,
      message: `Generated a 100% conflict-free timetable with all ${entries.length} periods scheduled, 0 overlaps, and all staff min/max limits satisfied.`,
      suggestions: [],
      durationMs,
      attempts,
      sameDayRepeats,
    };
  }

  if (unscheduled.length === 0 && conflicts.isValid && hasMinWarnings) {
    return {
      status: 'complete',
      entries,
      unscheduled: [],
      conflicts,
      staffStats,
      message: `All ${entries.length} periods scheduled with 0 overlaps. ${conflicts.minPerDayViolations.length} staff-day(s) are below your optional Min Periods / Day target.`,
      suggestions,
      durationMs,
      attempts,
      sameDayRepeats,
    };
  }

  return {
    status: 'partial',
    entries,
    unscheduled,
    conflicts,
    staffStats,
    message: `Scheduled ${entries.length} of ${totalRequired} periods with ${conflicts.teacherOverlaps.length + conflicts.classOverlaps.length} overlaps. ${unscheduled.length} period(s) could not fit under the current constraints.`,
    suggestions,
    durationMs,
    attempts,
    sameDayRepeats,
  };
}
