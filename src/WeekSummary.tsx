import { RefreshCw } from 'lucide-react';
import { formatDayMonth } from './calendarDates';
import { formatPriceKopecks, getLessonTotalPriceKopecks } from './lessonRules';
import { formatCount, LESSON_FORMS, STUDENT_FORMS } from './russianPlural';
import { scheduleStorageMode } from './scheduleStorage';
import { getStudentKey } from './students';
import type { Lesson } from './types';

export type WeekSummaryProps = {
  weekDays: string[];
  /** Lessons of any dates; the ones outside the week are ignored. */
  lessons: Lesson[];
  showPrices: boolean;
  onRefresh: () => void;
};

export function WeekSummary({ weekDays, lessons, showPrices, onRefresh }: WeekSummaryProps) {
  const firstDay = weekDays[0];
  const lastDay = weekDays[weekDays.length - 1];
  const weekLessons = lessons.filter((lesson) => lesson.date >= firstDay && lesson.date <= lastDay);
  const studentKeys = new Set(weekLessons.map((lesson) => getStudentKey(lesson.subject, lesson.student)));
  const totalPriceKopecks = weekLessons.reduce((total, lesson) => total + getLessonTotalPriceKopecks(lesson), 0);

  return (
    <section className="calendar-toolbar" aria-label="Текущая неделя">
      <div className="week-summary">
        <strong>{formatDayMonth(firstDay)} - {formatDayMonth(lastDay)}</strong>
        <span>{formatCount(weekLessons.length, LESSON_FORMS)}</span>
        {showPrices && <span>{formatPriceKopecks(totalPriceKopecks)}</span>}
        <span>{formatCount(studentKeys.size, STUDENT_FORMS)}</span>
      </div>
      <div className="storage-status" data-mode={scheduleStorageMode}>
        <span>{scheduleStorageMode === 'online' ? 'Контракт записан' : 'Локальный черновик'}</span>
        <button type="button" className="icon-button small-icon-button" onClick={onRefresh} title="Обновить данные">
          <RefreshCw size={16} />
        </button>
      </div>
    </section>
  );
}
