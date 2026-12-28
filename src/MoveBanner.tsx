import { X } from 'lucide-react';
import { formatDayMonth, formatWeekday } from './calendarDates';
import type { Lesson } from './types';

export type MoveBannerProps = {
  lesson: Lesson;
  /** Why the chosen time does not suit. It is told here, because the top of the page may be out of sight. */
  problem: string;
  onCancel: () => void;
};

/** Stays in sight while a lesson waits for its new time; a phone has no other way to move one than to tap. */
export function MoveBanner({ lesson, problem, onCancel }: MoveBannerProps) {
  return (
    <div className="move-banner">
      <p role="status">
        <strong>Переносим: {lesson.student}, {formatWeekday(lesson.date)}, {formatDayMonth(lesson.date)}, {lesson.time}.</strong>
        {' '}{problem || 'Нажми на свободное время в любой неделе и виде.'}
      </p>
      <button type="button" className="secondary-button" onClick={onCancel}>
        <X size={17} />
        Отмена
      </button>
    </div>
  );
}
