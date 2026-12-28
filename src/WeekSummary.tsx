import type { PropsWithChildren } from 'react';
import { RefreshCw } from 'lucide-react';
import { formatDayMonth } from './calendarDates';
import { formatPriceKopecks } from './lessonRules';
import { formatCount, LESSON_FORMS, STUDENT_FORMS } from './russianPlural';
import { summarizeLessons } from './scheduleOverview';
import { scheduleStorageMode } from './scheduleStorage';
import type { Lesson } from './types';

export type WeekSummaryProps = PropsWithChildren<{
  weekDays: string[];
  /** Lessons of any dates; the ones outside the week are ignored. */
  lessons: Lesson[];
  showPrices: boolean;
  onRefresh: () => void;
}>;

/** The line above the schedule: totals of the week, controls passed as children and the storage state. */
export function WeekSummary({ weekDays, lessons, showPrices, onRefresh, children }: WeekSummaryProps) {
  const firstDay = weekDays[0];
  const lastDay = weekDays[weekDays.length - 1];
  const { lessonCount, studentCount, totalPriceKopecks } = summarizeLessons(
    lessons.filter((lesson) => lesson.date >= firstDay && lesson.date <= lastDay),
  );

  return (
    <section className="calendar-toolbar" aria-label="Текущая неделя">
      <div className="week-summary">
        <strong>{formatDayMonth(firstDay)} - {formatDayMonth(lastDay)}</strong>
        <span>{formatCount(lessonCount, LESSON_FORMS)}</span>
        {showPrices && <span>{formatPriceKopecks(totalPriceKopecks)}</span>}
        <span>{formatCount(studentCount, STUDENT_FORMS)}</span>
      </div>
      {children}
      <div className="storage-status" data-mode={scheduleStorageMode}>
        <span>{scheduleStorageMode === 'online' ? 'Контракт записан' : 'Локальный черновик'}</span>
        <button type="button" className="icon-button small-icon-button" onClick={onRefresh} title="Обновить данные">
          <RefreshCw size={16} />
        </button>
      </div>
    </section>
  );
}
