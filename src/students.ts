import type { DraftStudent, Student, Subject } from './types';

type StudentName = Pick<Student, 'firstName' | 'lastName'>;

export const SUBJECT_LABELS: Record<Subject, string> = {
  english: 'Английский',
  physics: 'Физика',
};

export const SUBJECTS = Object.keys(SUBJECT_LABELS) as Subject[];

export function createEmptyStudent(): DraftStudent {
  return {
    firstName: '',
    lastName: '',
    subject: 'english',
    pricePerLesson: 0,
  };
}

/** Lessons refer to their student by this exact text, not by id. */
export function formatStudentName(student: StudentName) {
  return [student.firstName.trim(), student.lastName.trim()].filter(Boolean).join(' ');
}

/** Identifies a student inside a subject, ignoring letter case. */
export function getStudentKey(subject: Subject, studentName: string) {
  return `${subject}:${studentName.toLocaleLowerCase('ru')}`;
}

/** Turns any input into a whole non-negative price; invalid values become zero. */
export function normalizePrice(price: unknown) {
  const normalizedPrice = Number(price);
  return Number.isFinite(normalizedPrice) && normalizedPrice > 0 ? Math.round(normalizedPrice) : 0;
}

/** Finds students by the beginnings or parts of their names in any order; `е` also stands for `ё`. */
export function matchesName(student: StudentName, query: string) {
  const simplify = (text: string) => text.toLocaleLowerCase('ru').replace(/ё/g, 'е');
  const name = simplify(formatStudentName(student));
  return simplify(query).split(/\s+/).every((part) => name.includes(part));
}

export function sortStudents(students: Student[]) {
  return [...students].sort((first, second) => (
    first.subject.localeCompare(second.subject)
    || formatStudentName(first).localeCompare(formatStudentName(second), 'ru')
  ));
}

/** Explains why a student cannot be added, or returns `null` when the draft is valid. */
export function getNewStudentError(draft: DraftStudent, students: Student[]) {
  if (!draft.firstName.trim()) {
    return 'Укажи имя адепта.';
  }

  const draftKey = getStudentKey(draft.subject, formatStudentName(draft));
  const isDuplicate = students.some(
    (student) => getStudentKey(student.subject, formatStudentName(student)) === draftKey,
  );
  return isDuplicate ? 'Такой адепт уже есть в выбранном предмете.' : null;
}
