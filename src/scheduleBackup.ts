import { toIsoDate } from './calendarDates';
import type { Lesson, Student } from './types';

const BACKUP_FORMAT = 'golden-schedule-backup';

/** Increase it when stored fields change their meaning, so that older files can still be told apart. */
const BACKUP_VERSION = 1;

/** The file holds complete records with their ids, so nothing has to be guessed when restoring them. */
export function serializeBackup(contents: { students: Student[]; lessons: Lesson[] }, createdAt: Date) {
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

export function downloadTextFile(fileName: string, text: string, mimeType: string) {
  const url = URL.createObjectURL(new Blob([text], { type: mimeType }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  // Some browsers start reading the file only after the click has been handled.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
