import { addDays, getTodayIso } from './calendarDates';
import { sortLessons } from './lessons';
import { formatStudentName, normalizePrice, sortStudents } from './students';
import { supabase } from './supabaseClient';
import type { Lesson, Student, Subject } from './types';

/**
 * Reads and writes lessons and students. With Supabase configured the data lives in the database
 * and every failure is thrown to the caller; without it the data lives in this browser's localStorage.
 */

const STORAGE_KEY = 'tutor-scheduler-lessons-v1';
const STUDENTS_STORAGE_KEY = 'tutor-scheduler-students-v1';

const LESSON_SELECT = 'id, student, subject, lesson_date, lesson_time, duration_minutes, base_price_kopecks, note';
const STUDENT_SELECT = 'id, first_name, last_name, subject, price_per_lesson';

/** Supabase returns at most 1000 rows per request by default. */
const LESSON_PAGE_SIZE = 1000;

type LessonRow = {
  id: string;
  student: string;
  subject: Subject;
  lesson_date: string;
  lesson_time: string;
  duration_minutes?: number | null;
  base_price_kopecks?: number | null;
  note: string | null;
};

type StudentRow = {
  id: string;
  first_name: string;
  last_name: string | null;
  subject: Subject;
  price_per_lesson?: number | null;
};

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
    id: 'sample-1',
    student: 'Маша',
    subject: 'english',
    date: getTodayIso(),
    time: '10:00',
    durationMinutes: 60,
    basePriceKopecks: 0,
    note: 'Повторить Past Simple',
  },
  {
    id: 'sample-2',
    student: 'Миша',
    subject: 'physics',
    date: addDays(getTodayIso(), 1),
    time: '16:00',
    durationMinutes: 60,
    basePriceKopecks: 0,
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

export async function saveStudent(student: Student): Promise<Student> {
  if (!supabase) {
    writeLocalStudents([
      ...readLocalStudents().filter((item) => item.id !== student.id),
      student,
    ]);
    return student;
  }

  const { data, error } = await supabase
    .from('students')
    .upsert(studentToRow(student), { onConflict: 'id' })
    .select(STUDENT_SELECT)
    .single();

  if (error) {
    throw error;
  }

  return rowToStudent(data);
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
      .select(LESSON_SELECT, { count: 'exact' })
      .order('lesson_date', { ascending: true })
      .order('lesson_time', { ascending: true })
      // The id makes the order unambiguous, so no lesson is skipped or repeated between pages.
      .order('id', { ascending: true })
      .range(rows.length, rows.length + LESSON_PAGE_SIZE - 1);

    if (error) {
      throw error;
    }

    rows.push(...data);
    // The total decides when to stop because the server limit may be smaller than the page size.
    if (!data.length || rows.length >= (count ?? 0)) {
      return rows.map(rowToLesson);
    }
  }
}

/** Saves all lessons in one request, so a series is stored completely or not at all. */
export async function saveLessons(lessonsToSave: Lesson[]): Promise<Lesson[]> {
  const normalizedLessons = lessonsToSave.map(normalizeLesson);

  if (!supabase) {
    const ids = new Set(normalizedLessons.map((lesson) => lesson.id));
    writeLocalLessons([
      ...readLocalLessons().filter((lesson) => !ids.has(lesson.id)),
      ...normalizedLessons,
    ]);
    return normalizedLessons;
  }

  const { data, error } = await supabase
    .from('lessons')
    .upsert(normalizedLessons.map(lessonToRow), { onConflict: 'id' })
    .select(LESSON_SELECT);

  if (error) {
    throw error;
  }

  return data.map(rowToLesson);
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

function lessonToRow(lesson: Lesson) {
  return {
    id: lesson.id,
    student: lesson.student,
    subject: lesson.subject,
    lesson_date: lesson.date,
    lesson_time: lesson.time,
    duration_minutes: lesson.durationMinutes,
    base_price_kopecks: lesson.basePriceKopecks,
    note: lesson.note,
  };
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
  });
}

/**
 * Guards against stored values the types do not allow: an unknown duration becomes 60 minutes, and a
 * price that cannot be charged in whole kopecks becomes zero instead of being rounded to a guess.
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
