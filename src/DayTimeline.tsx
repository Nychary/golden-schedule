import { CheckCheck, Coins, Plus } from 'lucide-react';
import { formatLongDate } from './calendarDates';
import { minutesToTime } from './clockTime';
import type { Moment } from './currentMoment';
import { describeMarks } from './income';
import { formatPriceKopecks, getLessonEndTime, getLessonTotalPriceKopecks } from './lessonRules';
import { getDayLessons, getDayWindows, getLessonState, getWindowStarts, type FreeWindow } from './scheduleOverview';
import type { LessonViewProps } from './scheduleView';
import { SUBJECT_LABELS } from './students';
import type { Lesson } from './types';

export type DayTimelineProps = LessonViewProps & {
  day: string;
  now: Moment;
};

type TimelineEntry = { time: string } & (
  | { kind: 'lesson'; lesson: Lesson }
  | { kind: 'window'; window: FreeWindow }
  | { kind: 'now' }
);

/**
 * Lessons of a day from morning to evening. An editor also sees the free time, which adds a lesson or
 * accepts the one that is being moved, and marks lessons that have begun.
 */
export function DayTimeline({ day, now, ...lessonProps }: DayTimelineProps) {
  const { lessons, isEditor, isBusy, movingLesson, onChooseTime } = lessonProps;
  const dayLessons = getDayLessons(lessons, day);
  const entries: TimelineEntry[] = dayLessons.map((lesson) => ({ kind: 'lesson', time: lesson.time, lesson }));
  if (day === now.date) {
    entries.push({ kind: 'now', time: minutesToTime(now.minutes) });
  }
  if (isEditor) {
    // The present place of the moved lesson is free for the lesson itself.
    const otherLessons = lessons.filter((lesson) => lesson.id !== movingLesson?.id);
    entries.push(...getDayWindows(otherLessons, day, now).map((window) => (
      { kind: 'window' as const, time: window.from, window }
    )));
  }
  entries.sort((first, second) => first.time.localeCompare(second.time));

  return (
    <div className="day-timeline">
      {!dayLessons.length && <p>Занятий нет</p>}
      {entries.map((entry) => {
        if (entry.kind === 'now') {
          return <div className="timeline-now" key="now"><strong>{entry.time}</strong></div>;
        }
        if (entry.kind === 'window') {
          const { from, to } = entry.window;
          return movingLesson ? (
            <div
              className="timeline-target"
              role="group"
              aria-label={`Перенести на ${formatLongDate(day)}, свободно ${from}–${to}`}
              key={`window-${from}`}
            >
              {getWindowStarts(entry.window, movingLesson.durationMinutes).map((time) => (
                <button type="button" key={time} onClick={() => onChooseTime(day, time)} disabled={isBusy}>{time}</button>
              ))}
            </div>
          ) : (
            <button
              type="button"
              className="timeline-window"
              key={`window-${from}`}
              onClick={() => onChooseTime(day, from)}
              aria-label={`Добавить занятие, свободно ${from}–${to}`}
              disabled={isBusy}
            >
              <Plus size={18} aria-hidden="true" />
              <span>Свободно {from}–{to}</span>
              <span>Добавить занятие</span>
            </button>
          );
        }
        return (
          <TimelineLesson key={entry.lesson.id} lesson={entry.lesson} now={now} {...lessonProps} />
        );
      })}
    </div>
  );
}

type TimelineLessonProps = LessonViewProps & { lesson: Lesson; now: Moment };

function TimelineLesson({ lesson, now, isEditor, isBusy, showPrices, movingLesson, onChooseLesson, onMarkLessons }: TimelineLessonProps) {
  const cardProps = {
    className: `lesson-card timeline-lesson subject-${lesson.subject} ${lesson.id === movingLesson?.id ? 'is-moving' : ''}`,
    'data-lesson-id': lesson.id,
  };
  const stateLabel = describeState(lesson, now);
  const content = (
    <>
      <span className="timeline-time">
        <strong>{lesson.time}</strong>
        <span>до {getLessonEndTime(lesson)}</span>
      </span>
      <span className="timeline-details">
        <strong>{lesson.student}</strong>
        <span>
          {SUBJECT_LABELS[lesson.subject]}
          {showPrices && ` · ${formatPriceKopecks(getLessonTotalPriceKopecks(lesson))}`}
        </span>
        {lesson.topic && <small>Тема: {lesson.topic}</small>}
        {lesson.homework && <small>Задано: {lesson.homework}</small>}
        {lesson.note && <small>{lesson.note}</small>}
      </span>
      {stateLabel && <span className="timeline-state">{stateLabel}</span>}
    </>
  );

  if (!isEditor) {
    return <article {...cardProps}>{content}</article>;
  }

  return (
    <div className="timeline-entry">
      <button type="button" {...cardProps} onClick={() => onChooseLesson(lesson)}>{content}</button>
      {!movingLesson && getLessonState(lesson, now) !== 'upcoming' && (
        <div className="lesson-marks" role="group" aria-label={`Отметки: ${lesson.student}, ${lesson.time}`}>
          <button
            type="button"
            aria-pressed={lesson.isHeld}
            onClick={() => onMarkLessons([lesson], { isHeld: !lesson.isHeld })}
            disabled={isBusy}
          >
            <CheckCheck size={18} aria-hidden="true" />
            Проведён
          </button>
          <button
            type="button"
            aria-pressed={lesson.isPaid}
            onClick={() => onMarkLessons([lesson], { isPaid: !lesson.isPaid })}
            disabled={isBusy}
          >
            <Coins size={18} aria-hidden="true" />
            Оплачен
          </button>
        </div>
      )}
    </div>
  );
}

/** The marks say more about a past lesson than the fact that it is over. */
function describeState(lesson: Lesson, now: Moment) {
  const state = getLessonState(lesson, now);
  const marks = describeMarks(lesson);
  if (state === 'current') return ['Идёт сейчас', marks].filter(Boolean).join(', ');
  return marks || (state === 'past' ? 'Прошло' : '');
}
