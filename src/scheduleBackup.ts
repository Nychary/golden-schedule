import { isValidIsoDate, toIsoDate } from './calendarDates';
import { isValidTime } from './clockTime';
import { createEmptyLesson } from './lessons';
import { SUBJECTS } from './students';
import type { Lesson, Student } from './types';

export type ScheduleContents = { lessons: Lesson[]; students: Student[] };

const BACKUP_FORMAT = 'golden-schedule-backup';

/** Increase it when stored fields change their meaning, so that older files can still be told apart. */
const BACKUP_VERSION = 1;

/** Its message explains to the user why the file cannot be used. */
export class UnusableBackupError extends Error {}

/** The file holds complete records with their ids, so nothing has to be guessed when restoring them. */
export function serializeBackup(contents: ScheduleContents, createdAt: Date) {
  return JSON.stringify({
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: createdAt.toISOString(),
    students: contents.students,
    lessons: contents.lessons,
  }, null, 2);
}

/** `golden-schedule-2026-08-11-09-05.json`, in local time, so files sort by date and do not collide. */
export function getBackupFileName(createdAt: Date) {
  const time = [createdAt.getHours(), createdAt.getMinutes()].map((part) => String(part).padStart(2, '0')).join('-');
  return `golden-schedule-${toIsoDate(createdAt)}-${time}.json`;
}

/**
 * Reads a file made by `serializeBackup`. One wrong record makes the whole file unusable: restoring
 * replaces everything, so a part that was silently skipped would be deleted from the schedule.
 */
export function parseBackup(text: string): ScheduleContents & { createdAt: Date } {
  const file = parseJson(text);
  if (!isRecord(file) || file.format !== BACKUP_FORMAT) {
    throw new UnusableBackupError('Это не резервная копия расписания.');
  }
  if (typeof file.version !== 'number' || file.version > BACKUP_VERSION) {
    throw new UnusableBackupError('Копия сделана в более новой версии сайта. Обнови страницу и попробуй еще раз.');
  }

  const createdAt = new Date(String(file.createdAt));
  if (
    Number.isNaN(createdAt.getTime())
    || !isListOf(file.lessons, isLesson)
    || !isListOf(file.students, isStudent)
  ) {
    throw new UnusableBackupError('Файл повреждён, восстановить из него нельзя.');
  }

  return {
    createdAt,
    // Copies made before lessons had topics and marks lack those fields.
    lessons: file.lessons.map((lesson) => ({ ...createEmptyLesson(lesson.date, lesson.time), ...lesson })),
    students: file.students,
  };
}

/** Counts what has to be done to the stored records to make them equal to the copied ones. */
export function compareRecords<Entry extends Lesson | Student>(stored: Entry[], copied: Entry[]) {
  const storedById = new Map(stored.map((entry) => [entry.id, entry]));
  const kept = copied.filter(({ id }) => storedById.has(id));
  return {
    added: copied.length - kept.length,
    changed: kept.filter((entry) => !hasSameFields(entry, storedById.get(entry.id)!)).length,
    removed: stored.length - kept.length,
  };
}

function hasSameFields<Entry extends object>(first: Entry, second: Entry) {
  return (Object.keys(first) as Array<keyof Entry>).every((field) => first[field] === second[field]);
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Checks every entry and that no id is repeated. */
function isListOf<Entry extends { id: string }>(
  value: unknown,
  isEntry: (entry: unknown) => entry is Entry,
): value is Entry[] {
  return Array.isArray(value)
    && value.every(isEntry)
    && new Set(value.map(({ id }) => id)).size === value.length;
}

function isStudent(value: unknown): value is Student {
  return isRecord(value)
    && isNonEmptyString(value.id)
    && isNonEmptyString(value.firstName)
    && typeof value.lastName === 'string'
    && isSubject(value.subject)
    && isPrice(value.pricePerLesson);
}

function isLesson(value: unknown): value is Lesson {
  return isRecord(value)
    && isNonEmptyString(value.id)
    && isNonEmptyString(value.student)
    && isSubject(value.subject)
    && typeof value.date === 'string' && isValidIsoDate(value.date)
    && typeof value.time === 'string' && isValidTime(value.time)
    && (value.durationMinutes === 60 || value.durationMinutes === 90)
    && isPrice(value.basePriceKopecks)
    // Otherwise the price of the whole lesson is not a whole number and cannot be shown.
    && Number.isInteger((Number(value.basePriceKopecks) * value.durationMinutes) / 60)
    && typeof value.note === 'string'
    && [value.topic, value.homework].every((text) => text === undefined || typeof text === 'string')
    && [value.isHeld, value.isPaid].every((mark) => mark === undefined || typeof mark === 'boolean');
}

function isNonEmptyString(value: unknown) {
  return typeof value === 'string' && value !== '';
}

function isSubject(value: unknown) {
  return SUBJECTS.some((subject) => subject === value);
}

function isPrice(value: unknown) {
  return Number.isSafeInteger(value) && Number(value) >= 0;
}
