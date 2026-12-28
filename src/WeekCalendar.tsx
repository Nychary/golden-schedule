import { useMemo } from 'react';
import { Plus } from 'lucide-react';
import { formatLongDate } from './calendarDates';
import { DayHeadings } from './DayHeadings';
import { formatPriceKopecks, getLessonTotalPriceKopecks } from './lessonRules';
import { LessonMark } from './LessonMark';
import { LessonSummary } from './LessonSummary';
import { getLessonCardStyle, getSlotKey, groupLessonsBySlot, HOUR_ROWS } from './scheduleGrid';
import type { LessonViewProps } from './scheduleView';
import type { Lesson } from './types';
import { useLessonDrag } from './useLessonDrag';

export type WeekCalendarProps = LessonViewProps & {
  weekDays: string[];
  isLoading: boolean;
  onMoveLesson: (lesson: Lesson, date: string, time: string) => void;
};

/** The editable week: a slot creates a lesson, a card opens it, dragging a card moves it. */
export function WeekCalendar({
  weekDays,
  lessons,
  isEditor,
  isLoading,
  isBusy,
  showPrices,
  movingLesson,
  onChooseTime,
  onChooseLesson,
  onMoveLesson,
}: WeekCalendarProps) {
  const { startDrag, endDrag, dropLesson } = useLessonDrag(lessons, onMoveLesson);
  const lessonsBySlot = useMemo(() => groupLessonsBySlot(lessons), [lessons]);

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
                onClick={() => (lessonAtRowStart ? onChooseLesson(lessonAtRowStart) : onChooseTime(day, rowTime))}
                onDragOver={(event) => event.preventDefault()}
                onDrop={() => dropLesson(day, rowTime)}
                aria-label={`Ячейка ${formatLongDate(day)}, ${rowTime}`}
                disabled={isBusy || !isEditor}
              >
                {slotLessons.length ? (
                  <span className="slot-lessons">
                    {slotLessons.map((lesson) => (
                      <article
                        className={`lesson-card subject-${lesson.subject} ${lesson.id === movingLesson?.id ? 'is-moving' : ''}`}
                        data-lesson-id={lesson.id}
                        draggable={isEditor && !isBusy}
                        key={lesson.id}
                        style={getLessonCardStyle(lesson)}
                        onClick={(event) => {
                          event.stopPropagation();
                          if (isEditor) {
                            onChooseLesson(lesson);
                          }
                        }}
                        onDragStart={() => startDrag(lesson)}
                        onDragEnd={endDrag}
                      >
                        <LessonSummary lesson={lesson} studentName={lesson.student} />
                        {showPrices && (
                          <small className="lesson-price">{formatPriceKopecks(getLessonTotalPriceKopecks(lesson))}</small>
                        )}
                        {lesson.topic && <small>{lesson.topic}</small>}
                        {lesson.note && <small>{lesson.note}</small>}
                        <LessonMark lesson={lesson} />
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
