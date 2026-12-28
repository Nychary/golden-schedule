import { addDays, getTodayIso } from './calendarDates';
import { createEmptyLesson, mergeLessonUpdates, sortLessons } from './lessons';
import { formatStudentName, normalizePrice, sortStudents } from './students';
import { supabase } from './supabaseClient';
import type { Lesson, LessonChanges, Student, Subject } from './types';

/**
 * Reads and writes lessons and students. With Supabase configured the data lives in the database
 * and every failure is thrown to the caller; without it the data lives in this browser's localStorage.
 *
 * Adding and changing are separate operations. A single "save" would bring back a record that was
 * deleted on another device while this page still showed it.
 */

const STORAGE_KEY = 'tutor-scheduler-lessons-v1';
const STUDENTS_STORAGE_KEY = 'tutor-scheduler-students-v1';

const STUDENT_SELECT = 'id, first_name, last_name, subject, price_per_lesson';

/** Supabase returns at most 1000 rows per request by default. */
const LESSON_PAGE_SIZE = 1000;

/** The ids travel in the address of the request, and its length is limited. */
const MAX_IDS_PER_REQUEST = 100;

type LessonRow = {
  id: string;
  student: string;
  subject: Subject;
  lesson_date: string;
  lesson_time: string;
  duration_minutes?: number | null;
  base_price_kopecks?: number | null;
  note: string | null;
  topic?: string;
  homework?: string;
  is_held?: boolean;
  is_paid?: boolean;
};

type Row = Record<string, unknown>;

const LESSON_COLUMNS: Record<keyof Lesson, string> = {
  id: 'id',
  student: 'student',
  subject: 'subject',
  date: 'lesson_date',
  time: 'lesson_time',
  durationMinutes: 'duration_minutes',
  basePriceKopecks: 'base_price_kopecks',
  note: 'note',
  topic: 'topic',
  homework: 'homework',
  isHeld: 'is_held',
  isPaid: 'is_paid',
};

/**
 * Columns that an existing database gets only when schema.sql is run again. The site is published
 * before that, so new lessons mention them only when they are filled in.
 */
const LATER_COLUMNS = ['topic', 'homework', 'is_held', 'is_paid'];

const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

type StudentRow = {
  id: string;
  first_name: string;
  last_name: string | null;
  subject: Subject;
  price_per_lesson?: number | null;
};

/** Some of the lessons were changed and the rest were not. */
export class PartlySavedError extends Error {}

/** The record to change is not there: it was deleted on another device or the rights were taken away. */
export class MissingRecordError extends Error {}

export const scheduleStorageMode = supabase ? 'online' : 'local';

/** Demo data for the local mode; it is shown until the first change is saved. */
const INITIAL_STUDENTS: Student[] = ([
  { id: 'student-1', firstName: 'Ярослав', lastName: '', subject: 'english' },
  { id: 'student-2', firstName: 'Маша', lastName: '', subject: 'english' },
  { id: 'student-3', firstName: 'Даша', lastName: '', subject: 'english' },
  { id: 'student-4', firstName: 'Артём', lastName: '', subject: 'physics' },
  { id: 'student-5', firstName: 'Катя', lastName: '1', subject: 'physics' },
  { id: 'student-6', firstName: 'Катя', lastName: '2', subject: 'physics' },
  { id: 'student-7', firstName: 'Миша', lastName: '', subject: 'physics' },
  { id: 'student-8', firstName: 'Соня', lastName: '', subject: 'physics' },
] as Array<Omit<Student, 'pricePerLesson'>>).map((student) => ({ ...student, pricePerLesson: 0 }));

const INITIAL_LESSONS: Lesson[] = [
  {
    ...createEmptyLesson(getTodayIso(), '10:00'),
    id: 'sample-1',
    student: 'Маша',
    note: 'Повторить Past Simple',
  },
  {
    ...createEmptyLesson(addDays(getTodayIso(), 1), '16:00'),
    id: 'sample-2',
    student: 'Миша',
    subject: 'physics',
    note: 'Задачи на силу трения',
  },
];

export async function loadStudents(): Promise<Student[]> {
  if (!supabase) {
    return readLocalStudents();
  }

  const { data, error } = await supabase
    .from('students')
    .select(STUDENT_SELECT)
    .order('subject', { ascending: true })
    .order('first_name', { ascending: true })
    .order('last_name', { ascending: true });

  if (error) {
    throw error;
  }

  return data.map(rowToStudent);
}

export async function createStudent(student: Student): Promise<void> {
  if (!supabase) {
    writeLocalStudents([...readLocalStudents(), student]);
    return;
  }

  const { error } = await supabase.from('students').insert(studentToRow(student));

  if (error) {
    throw error;
  }
}

/** Rejects with `MissingRecordError` when there is no such student. */
export async function saveStudentPrice(studentId: string, pricePerLesson: number): Promise<void> {
  if (!supabase) {
    const students = readLocalStudents();
    if (!students.some((student) => student.id === studentId)) {
      throw new MissingRecordError();
    }
    writeLocalStudents(students.map((student) => (
      student.id === studentId ? { ...student, pricePerLesson } : student
    )));
    return;
  }

  const { data, error } = await supabase
    .from('students')
    .update({ price_per_lesson: pricePerLesson })
    .eq('id', studentId)
    .select('id');

  if (error) {
    throw error;
  }
  if (!data.length) {
    throw new MissingRecordError();
  }
}

/** Lessons keep the name and price of a removed student. */
export async function removeStudent(studentId: string): Promise<void> {
  if (!supabase) {
    writeLocalStudents(readLocalStudents().filter((student) => student.id !== studentId));
    return;
  }

  const { error } = await supabase.from('students').delete().eq('id', studentId);

  if (error) {
    throw error;
  }
}

/**
 * Loads the whole schedule page by page. A single request would silently drop the latest
 * lessons once the table outgrows the server's row limit.
 */
export async function loadLessons(): Promise<Lesson[]> {
  if (!supabase) {
    return readLocalLessons();
  }

  const rows: LessonRow[] = [];
  while (true) {
    const { data, error, count } = await supabase
      .from('lessons')
      // Every column instead of a list, so the site still works with a database whose
      // schema.sql has not been run since the last columns were added.
      .select('*', { count: 'exact' })
      .order('lesson_date', { ascending: true })
      .order('lesson_time', { ascending: true })
      // The id makes the order unambiguous, so no lesson is skipped or repeated between pages.
      .order('id', { ascending: true })
      .range(rows.length, rows.length + LESSON_PAGE_SIZE - 1);

    if (error) {
      throw error;
    }

    rows.push(...(data as LessonRow[]));
    // The total decides when to stop because the server limit may be smaller than the page size.
    if (!data.length || rows.length >= (count ?? 0)) {
      return rows.map(rowToLesson);
    }
  }
}

/** Adds all lessons in one request, so a series is stored completely or not at all. */
export async function createLessons(newLessons: Lesson[]): Promise<void> {
  const lessons = newLessons.map(normalizeLesson);

  if (!supabase) {
    writeLocalLessons([...readLocalLessons(), ...lessons]);
    return;
  }

  const { error } = await supabase.from('lessons').insert(omitUnusedColumns(lessons.map(lessonToRow)));

  if (error) {
    throw error;
  }
}

/**
 * Changes only the given fields, so an edit made on another device to the rest of the lesson stays.
 * Lessons that are no longer stored are skipped; returns the ids of the ones that were changed.
 * Different changes need separate requests, so a failure can leave a part of them written.
 */
export async function updateLessons(updates: LessonChanges[]): Promise<string[]> {
  if (!supabase) {
    const lessons = readLocalLessons();
    writeLocalLessons(mergeLessonUpdates(lessons, updates));
    const storedIds = new Set(lessons.map((lesson) => lesson.id));
    return updates.map(({ id }) => id).filter((id) => storedIds.has(id));
  }

  const updatedIds: string[] = [];
  for (const { row, ids } of groupByChange(updates)) {
    const { data, error } = await supabase.from('lessons').update(row).in('id', ids).select('id');

    if (error) {
      throw updatedIds.length ? new PartlySavedError() : error;
    }

    updatedIds.push(...data.map(({ id }: { id: string }) => id));
  }
  return updatedIds;
}

/** Makes the stored schedule equal to the given one, completely or not at all. */
export async function restoreSchedule({ lessons, students }: { lessons: Lesson[]; students: Student[] }) {
  if (!supabase) {
    writeLocalLessons(lessons);
    writeLocalStudents(students);
    return;
  }

  const { error } = await supabase.rpc('restore_schedule', {
    p_lessons: lessons.map((lesson) => lessonToRow({ ...lesson, id: toDatabaseId(lesson.id) })),
    p_students: students.map((student) => studentToRow({ ...student, id: toDatabaseId(student.id) })),
  });

  if (error) {
    throw error;
  }
}

export async function removeLesson(lessonId: string): Promise<void> {
  await removeLessons([lessonId]);
}

export async function removeLessons(lessonIds: string[]): Promise<void> {
  if (!lessonIds.length) {
    return;
  }

  if (!supabase) {
    const lessonIdsToRemove = new Set(lessonIds);
    writeLocalLessons(readLocalLessons().filter((lesson) => !lessonIdsToRemove.has(lesson.id)));
    return;
  }

  const { error } = await supabase.from('lessons').delete().in('id', lessonIds);

  if (error) {
    throw error;
  }
}

/**
 * Lessons saved by early versions have no duration or price. They get 60 minutes and the current
 * price of their student, and the result is stored so a later price change cannot rewrite history.
 */
function readLocalLessons() {
  let normalizedLessons: Lesson[];
  let needsMigration = false;

  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) {
      return INITIAL_LESSONS;
    }

    const students = readLocalStudents();
    normalizedLessons = (JSON.parse(stored) as Lesson[]).map((storedLesson) => {
      const matchedStudent = students.find((student) =>
        student.subject === storedLesson.subject && formatStudentName(student) === storedLesson.student,
      );
      const normalizedLesson = normalizeLesson({
        ...storedLesson,
        basePriceKopecks: 'basePriceKopecks' in storedLesson
          ? storedLesson.basePriceKopecks
          : (matchedStudent?.pricePerLesson ?? 0) * 100,
      });

      if (
        storedLesson.durationMinutes !== normalizedLesson.durationMinutes
        || storedLesson.basePriceKopecks !== normalizedLesson.basePriceKopecks
      ) {
        needsMigration = true;
      }

      return normalizedLesson;
    });
  } catch {
    return INITIAL_LESSONS;
  }

  if (needsMigration) {
    writeLocalLessons(normalizedLessons);
  }

  return normalizedLessons;
}

function writeLocalLessons(lessons: Lesson[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(sortLessons(lessons)));
}

function readLocalStudents() {
  try {
    const stored = localStorage.getItem(STUDENTS_STORAGE_KEY);
    return stored ? (JSON.parse(stored) as Student[]).map(normalizeStudent) : INITIAL_STUDENTS;
  } catch {
    return INITIAL_STUDENTS;
  }
}

function writeLocalStudents(students: Student[]) {
  localStorage.setItem(STUDENTS_STORAGE_KEY, JSON.stringify(sortStudents(students)));
}

/** The columns of the given fields; the absent ones stay absent. */
function lessonToRow(lesson: Partial<Lesson>): Row {
  return Object.fromEntries(
    Object.entries(LESSON_COLUMNS)
      .filter(([field]) => field in lesson)
      .map(([field, column]) => [column, lesson[field as keyof Lesson]]),
  );
}

/** See `LATER_COLUMNS`. The rows of one request must have the same columns, so all of them are looked at. */
function omitUnusedColumns(rows: Row[]) {
  const unused = LATER_COLUMNS.filter((column) => !rows.some((row) => row[column]));
  return rows.map((row) => Object.fromEntries(Object.entries(row).filter(([column]) => !unused.includes(column))));
}

/** One request can give many lessons the same values, but not different ones. */
function groupByChange(updates: LessonChanges[]) {
  const idsByChange = new Map<string, string[]>();
  for (const { id, ...changes } of updates) {
    const change = JSON.stringify(lessonToRow(changes));
    idsByChange.set(change, [...(idsByChange.get(change) ?? []), id]);
  }

  return [...idsByChange].flatMap(([change, ids]) => {
    const row = JSON.parse(change) as Row;
    const requestCount = Math.ceil(ids.length / MAX_IDS_PER_REQUEST);
    return Array.from({ length: requestCount }, (_, index) => ({
      row,
      ids: ids.slice(index * MAX_IDS_PER_REQUEST, (index + 1) * MAX_IDS_PER_REQUEST),
    }));
  });
}

/** Records of the local mode have short ids. Nothing refers to them, so the database can get new ones. */
function toDatabaseId(id: string) {
  return UUID_PATTERN.test(id) ? id : crypto.randomUUID();
}

function studentToRow(student: Student) {
  return {
    id: student.id,
    first_name: student.firstName,
    last_name: student.lastName,
    subject: student.subject,
    price_per_lesson: student.pricePerLesson,
  };
}

function rowToLesson(row: LessonRow): Lesson {
  return normalizeLesson({
    id: row.id,
    student: row.student,
    subject: row.subject,
    date: row.lesson_date,
    // Postgres returns HH:MM:SS.
    time: row.lesson_time.slice(0, 5),
    durationMinutes: row.duration_minutes as Lesson['durationMinutes'],
    basePriceKopecks: row.base_price_kopecks as number,
    note: row.note ?? '',
    topic: row.topic as string,
    homework: row.homework as string,
    isHeld: row.is_held as boolean,
    isPaid: row.is_paid as boolean,
  });
}

/**
 * Guards against stored values the types do not allow: an unknown duration becomes 60 minutes, and a
 * price that cannot be charged in whole kopecks becomes zero instead of being rounded to a guess.
 * Lessons saved in the browser by earlier versions also lack the fields that were added later.
 */
function normalizeLesson(lesson: Lesson): Lesson {
  const durationMinutes = lesson.durationMinutes === 90 ? 90 : 60;
  const price = Number(lesson.basePriceKopecks);
  const totalPriceKopecks = (price * durationMinutes) / 60;
  const hasRepresentablePrice =
    Number.isSafeInteger(price)
    && price >= 0
    && Number.isSafeInteger(totalPriceKopecks);

  return {
    ...lesson,
    durationMinutes,
    basePriceKopecks: hasRepresentablePrice ? price : 0,
    topic: lesson.topic ?? '',
    homework: lesson.homework ?? '',
    isHeld: lesson.isHeld ?? false,
    isPaid: lesson.isPaid ?? false,
  };
}

function rowToStudent(row: StudentRow): Student {
  return normalizeStudent({
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name ?? '',
    subject: row.subject,
    pricePerLesson: row.price_per_lesson ?? 0,
  });
}

function normalizeStudent(student: Student): Student {
  return {
    ...student,
    pricePerLesson: normalizePrice(student.pricePerLesson),
  };
}
