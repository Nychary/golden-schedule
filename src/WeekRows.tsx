import { useRef, type CSSProperties, type DragEvent, type KeyboardEvent, type MutableRefObject } from 'react';
import { formatDayMonth, formatLongDate, formatWeekday, getDayOfMonth } from './calendarDates';
import { minutesToTime, timeToMinutes, toFullHour } from './clockTime';
import { useCurrentMoment, type Moment } from './currentMoment';
import {
  doLessonsOverlap,
  formatPriceKopecks,
  getLessonEndTime,
  getLessonTotalPriceKopecks,
  isLessonWithinSchedule,
  SCHEDULE_END_MINUTES,
  SCHEDULE_START_MINUTES,
} from './lessonRules';
import { formatCount, LESSON_FORMS } from './russianPlural';
import { getNearestHourRow, getTrackShare, HOUR_ROWS } from './scheduleGrid';
import { getDayLessons, summarizeLessons } from './scheduleOverview';
import type { LessonViewProps } from './scheduleView';
import { LessonMark } from './LessonMark';
import { SUBJECT_LABELS } from './students';
import type { Lesson } from './types';
import { useLessonDrag } from './useLessonDrag';

export type WeekRowsProps = LessonViewProps & {
  weekDays: string[];
  onMoveLesson: (lesson: Lesson, date: string, time: string) => void;
};

/** The week with a row for every day and the hours from left to right, so that it fits on one screen. */
export function WeekRows({ weekDays, onMoveLesson, ...lessonProps }: WeekRowsProps) {
  const now = useCurrentMoment();
  const drag = useLessonDrag(lessonProps.lessons, onMoveLesson);
  const grabOffset = useRef(0);

  return (
    <section className="week-rows" aria-label="Неделя строками">
      <div className="week-row week-rows-header">
        <span className="week-row-day">{formatDayMonth(weekDays[0])}–{formatDayMonth(weekDays[weekDays.length - 1])}</span>
        <div className="week-row-hours">
          {HOUR_ROWS.map((rowTime) => <span key={rowTime}>{rowTime}</span>)}
        </div>
        <span className="week-row-total">За день</span>
      </div>
      {weekDays.map((day) => <DayRow key={day} day={day} now={now} drag={drag} grabOffset={grabOffset} {...lessonProps} />)}
    </section>
  );
}

type DayRowProps = LessonViewProps & {
  day: string;
  now: Moment;
  drag: ReturnType<typeof useLessonDrag>;
  /** Pixels between the pointer and the start of the hour of the dragged lesson; shared by all rows. */
  grabOffset: MutableRefObject<number>;
};

function DayRow({
  day,
  now,
  drag,
  grabOffset,
  lessons,
  isEditor,
  isBusy,
  showPrices,
  movingLesson,
  onChooseTime,
  onChooseLesson,
}: DayRowProps) {
  const dayLessons = getDayLessons(lessons, day);
  const { lessonCount, totalPriceKopecks } = summarizeLessons(dayLessons);
  const canChange = isEditor && !isBusy;
  const isToday = day === now.date;
  const isWorkingTime = now.minutes >= SCHEDULE_START_MINUTES && now.minutes <= SCHEDULE_END_MINUTES;

  function grabLesson(event: DragEvent<HTMLElement>, lesson: Lesson) {
    const track = event.currentTarget.parentElement!.getBoundingClientRect();
    const hourStart = track.left + getTrackShare(timeToMinutes(toFullHour(lesson.time))) * track.width;
    grabOffset.current = event.clientX - hourStart;
    drag.startDrag(lesson);
  }

  /**
   * The hour is found by the pointer, because cards cover the slots under them. It is the hour the
   * card points at, not the pointer: the pointer may hold the card by its far end.
   */
  function dropOnTrack(event: DragEvent<HTMLElement>) {
    const track = event.currentTarget.getBoundingClientRect();
    drag.dropLesson(day, getNearestHourRow((event.clientX - grabOffset.current - track.left) / track.width));
  }

  return (
    <div className={`week-row ${isToday ? 'is-today' : ''}`} data-day={day}>
      <div className="week-row-day">
        <strong>{getDayOfMonth(day)}</strong>
        <span>{formatWeekday(day)}</span>
      </div>
      <div
        className="week-row-track"
        onDragOver={canChange ? (event) => event.preventDefault() : undefined}
        onDrop={canChange ? dropOnTrack : undefined}
      >
        {isEditor && findFreeStarts(day, dayLessons, movingLesson).map(({ time, width }) => (
          <button
            type="button"
            className="week-row-slot"
            key={time}
            style={getTrackStyle(timeToMinutes(time), width)}
            onClick={() => onChooseTime(day, time)}
            aria-label={`${movingLesson ? 'Перенести на' : 'Добавить занятие'} ${formatLongDate(day)}, ${time}`}
            disabled={isBusy}
          >
            +
          </button>
        ))}
        {dayLessons.map((lesson) => (
          <article
            className={`lesson-card week-row-lesson subject-${lesson.subject} ${lesson.id === movingLesson?.id ? 'is-moving' : ''}`}
            data-lesson-id={lesson.id}
            key={lesson.id}
            style={getTrackStyle(timeToMinutes(lesson.time), lesson.durationMinutes)}
            title={[lesson.student, lesson.topic, lesson.note].filter(Boolean).join('. ')}
            draggable={canChange}
            onDragStart={(event) => grabLesson(event, lesson)}
            onDragEnd={drag.endDrag}
            {...(isEditor && getButtonProps(() => onChooseLesson(lesson)))}
          >
            <strong>{lesson.student}</strong>
            <span>{SUBJECT_LABELS[lesson.subject]}</span>
            <span className="lesson-time">{lesson.time}–{getLessonEndTime(lesson)}</span>
            {showPrices && (
              <small className="lesson-price">{formatPriceKopecks(getLessonTotalPriceKopecks(lesson))}</small>
            )}
            <LessonMark lesson={lesson} />
          </article>
        ))}
        {isToday && isWorkingTime && (
          <span className="week-row-now" style={{ left: `${getTrackShare(now.minutes) * 100}%` }}>{minutesToTime(now.minutes)}</span>
        )}
      </div>
      <div className="week-row-total">
        {lessonCount ? <strong>{formatCount(lessonCount, LESSON_FORMS)}</strong> : <span>Свободно</span>}
        {showPrices && lessonCount > 0 && <span>{formatPriceKopecks(totalPriceKopecks)}</span>}
      </div>
    </div>
  );
}

function getTrackStyle(startMinutes: number, durationMinutes: number): CSSProperties {
  return {
    left: `${getTrackShare(startMinutes) * 100}%`,
    width: `${getTrackShare(SCHEDULE_START_MINUTES + durationMinutes) * 100}%`,
  };
}

/**
 * Where an hour lesson, or the one that is being moved, can start: at the beginning of an hour or,
 * when that is taken, in its second half.
 */
function findFreeStarts(date: string, dayLessons: Lesson[], movingLesson?: Lesson) {
  const { id, durationMinutes } = movingLesson ?? { id: '', durationMinutes: 60 as const };
  const canStartAt = (time: string) => {
    const lesson = { id, date, time, durationMinutes };
    return isLessonWithinSchedule(lesson)
      && !dayLessons.some((dayLesson) => dayLesson.id !== id && doLessonsOverlap(lesson, dayLesson));
  };

  return HOUR_ROWS.flatMap((rowTime) => {
    const halfPast = minutesToTime(timeToMinutes(rowTime) + 30);
    if (canStartAt(rowTime)) return [{ time: rowTime, width: 60 }];
    return canStartAt(halfPast) ? [{ time: halfPast, width: 30 }] : [];
  });
}

/** A real button cannot be dragged in Firefox, so a card only behaves like one. */
function getButtonProps(onPress: () => void) {
  return {
    role: 'button',
    tabIndex: 0,
    onClick: onPress,
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onPress();
      }
    },
  };
}
