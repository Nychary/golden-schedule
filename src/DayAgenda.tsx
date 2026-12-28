import { formatDayMonth, formatFullWeekday, formatWeekday, getDayOfMonth } from './calendarDates';
import { useCurrentMoment } from './currentMoment';
import { DayTimeline } from './DayTimeline';
import { formatPriceKopecks } from './lessonRules';
import { formatCount, LESSON_FORMS } from './russianPlural';
import { getDayLessons, summarizeLessons } from './scheduleOverview';
import type { LessonViewProps } from './scheduleView';

/** More dots would not fit under the day number on a phone. */
const MAX_DOTS = 8;

export type DayAgendaProps = LessonViewProps & {
  weekDays: string[];
  selectedDay: string;
  onSelectDay: (day: string) => void;
};

/** One day with large cards and the days of its week above them; made for a phone. */
export function DayAgenda({ weekDays, selectedDay, onSelectDay, ...lessonProps }: DayAgendaProps) {
  const now = useCurrentMoment();
  const { lessonCount, totalPriceKopecks } = summarizeLessons(getDayLessons(lessonProps.lessons, selectedDay));

  return (
    <section className="day-agenda" aria-label="Расписание на день">
      <div className="day-strip" role="group" aria-label="Дни недели">
        {weekDays.map((day) => {
          const count = getDayLessons(lessonProps.lessons, day).length;
          return (
            <button
              type="button"
              className={day === now.date ? 'is-today' : ''}
              key={day}
              onClick={() => onSelectDay(day)}
              aria-pressed={day === selectedDay}
              aria-label={`${formatFullWeekday(day)}, ${formatDayMonth(day)}: ${formatCount(count, LESSON_FORMS)}`}
            >
              <span>{formatWeekday(day)}</span>
              <strong>{getDayOfMonth(day)}</strong>
              <span className="day-dots">{'•'.repeat(Math.min(count, MAX_DOTS))}</span>
            </button>
          );
        })}
      </div>
      <div className="view-panel">
        <header className="day-agenda-title">
          <h2>{formatFullWeekday(selectedDay)}, {formatDayMonth(selectedDay)}</h2>
          {lessonCount > 0 && (
            <p>
              {formatCount(lessonCount, LESSON_FORMS)}
              {lessonProps.showPrices && ` · ${formatPriceKopecks(totalPriceKopecks)}`}
            </p>
          )}
        </header>
        <DayTimeline day={selectedDay} now={now} {...lessonProps} />
      </div>
    </section>
  );
}
