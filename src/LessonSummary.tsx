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
        {SUBJECT_LABELS[lesson.subject]} ·{' '}
        <span className="lesson-time">{lesson.time}–{getLessonEndTime(lesson)}</span>
      </span>
      <strong>{studentName}</strong>
    </>
  );
}
