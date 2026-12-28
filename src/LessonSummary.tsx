import { getLessonEndTime } from './lessonRules';
import { SUBJECT_LABELS } from './students';
import type { Lesson } from './types';

export type LessonSummaryProps = {
  lesson: Pick<Lesson, 'subject' | 'time' | 'durationMinutes'>;
  studentName: string;
};

/** The part of a lesson card that the private and the public calendars have in common. */
export function LessonSummary({ lesson, studentName }: LessonSummaryProps) {
  return (
    <>
      <span>
        {/* The no-break space keeps the dot from starting a line of its own in a narrow card. */}
        {SUBJECT_LABELS[lesson.subject]}&nbsp;·{' '}
        <span className="lesson-time">{lesson.time}–{getLessonEndTime(lesson)}</span>
      </span>
      <strong>{studentName}</strong>
    </>
  );
}
