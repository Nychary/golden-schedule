import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { formatLongDate } from './calendarDates';
import { DayHeadings } from './DayHeadings';
import { formatPriceKopecks, getLessonTotalPriceKopecks } from './lessonRules';
import { LessonSummary } from './LessonSummary';
import { getDropTime, getLessonCardStyle, getSlotKey, groupLessonsBySlot, HOUR_ROWS } from './scheduleGrid';
import type { Lesson } from './types';

export type WeekCalendarProps = {
  weekDays: string[];
  lessons: Lesson[];
  isEditor: boolean;
  isLoading: boolean;
  isSaving: boolean;
  showPrices: boolean;
  onCreateLesson: (date: string, time: string) => void;
  onEditLesson: (lesson: Lesson) => void;
  onMoveLesson: (lesson: Lesson, date: string, time: string) => void;
};

/** The editable week: a slot creates a lesson, a card opens it, dragging a card moves it. */
export function WeekCalendar({
  weekDays,
  lessons,
  isEditor,
  isLoading,
  isSaving,
  showPrices,
  onCreateLesson,
  onEditLesson,
  onMoveLesson,
}: WeekCalendarProps) {
  const [draggedLessonId, setDraggedLessonId] = useState<string | null>(null);
  const lessonsBySlot = useMemo(() => groupLessonsBySlot(lessons), [lessons]);

  function dropLesson(date: string, rowTime: string) {
    const draggedLesson = lessons.find((lesson) => lesson.id === draggedLessonId);
    if (draggedLesson) {
      onMoveLesson(draggedLesson, date, getDropTime(draggedLesson, rowTime));
    }
    setDraggedLessonId(null);
  }

  return (
    <section className="calendar" aria-label="Недельное расписание">
      <div className="calendar-grid calendar-header">
        <div className="time-heading">Время</div>
        <DayHeadings weekDays={weekDays} className="day-heading" />
      </div>

      {HOUR_ROWS.map((rowTime) => (
        <div className="calendar-grid calendar-row" key={rowTime}>
          <div className="time-cell">{rowTime}</div>
          {weekDays.map((day) => {
            const slotLessons = lessonsBySlot[getSlotKey(day, rowTime)] ?? [];
            const lessonAtRowStart = slotLessons.find((lesson) => lesson.time === rowTime);

            // Everyone but an editor gets disabled slots, which receive neither clicks nor drops.
            return (
              <button
                type="button"
                className={`slot ${slotLessons.length ? 'has-lesson' : ''}`}
                key={day}
                onClick={() => (lessonAtRowStart ? onEditLesson(lessonAtRowStart) : onCreateLesson(day, rowTime))}
                onDragOver={(event) => event.preventDefault()}
                onDrop={() => dropLesson(day, rowTime)}
                aria-label={`Ячейка ${formatLongDate(day)}, ${rowTime}`}
                disabled={isLoading || isSaving || !isEditor}
              >
                {slotLessons.length ? (
                  <span className="slot-lessons">
                    {slotLessons.map((lesson) => (
                      <article
                        className={`lesson-card subject-${lesson.subject}`}
                        data-lesson-id={lesson.id}
                        draggable={isEditor && !isSaving}
                        key={lesson.id}
                        style={getLessonCardStyle(lesson)}
                        onClick={(event) => {
                          event.stopPropagation();
                          if (isEditor) {
                            onEditLesson(lesson);
                          }
                        }}
                        onDragStart={() => setDraggedLessonId(lesson.id)}
                        onDragEnd={() => setDraggedLessonId(null)}
                      >
                        <LessonSummary lesson={lesson} studentName={lesson.student} />
                        {showPrices && (
                          <small className="lesson-price">{formatPriceKopecks(getLessonTotalPriceKopecks(lesson))}</small>
                        )}
                        {lesson.note && <small>{lesson.note}</small>}
                      </article>
                    ))}
                  </span>
                ) : (
                  <span className="empty-slot">
                    {isEditor && <Plus size={15} aria-hidden="true" />}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      ))}

      {isLoading && <div className="calendar-state">Загружаю расписание...</div>}
    </section>
  );
}
