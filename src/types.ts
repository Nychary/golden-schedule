export type Subject = 'english' | 'physics';

export type LessonDurationMinutes = 60 | 90;

export type Student = {
  id: string;
  firstName: string;
  lastName: string;
  subject: Subject;
  pricePerLesson: number;
};

export type Lesson = {
  id: string;
  student: string;
  subject: Subject;
  date: string;
  time: string;
  durationMinutes: LessonDurationMinutes;
  basePriceKopecks: number;
  note: string;
  topic: string;
  homework: string;
  /** Set by hand: a lesson whose time has passed may have been cancelled. */
  isHeld: boolean;
  /** A lesson can also be paid in advance. */
  isPaid: boolean;
};

export type LessonMarks = Partial<Pick<Lesson, 'isHeld' | 'isPaid'>>;

/** The id of a stored lesson and only the fields that change. */
export type LessonChanges = Pick<Lesson, 'id'> & Partial<Lesson>;

export type DraftLesson = Omit<Lesson, 'id'> & { id?: string };

export type DraftStudent = Omit<Student, 'id'>;
