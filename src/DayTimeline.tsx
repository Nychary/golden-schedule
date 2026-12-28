import { Plus } from 'lucide-react';
import { minutesToTime } from './clockTime';
import type { Moment } from './currentMoment';
import { formatPriceKopecks, getLessonEndTime, getLessonTotalPriceKopecks } from './lessonRules';
import { getDayLessons, getDayWindows, getLessonState, type FreeWindow, type LessonState } from './scheduleOverview';
import type { LessonViewProps } from './scheduleView';
import { SUBJECT_LABELS } from './students';
import type { Lesson } from './types';

const STATE_LABELS: Record<LessonState, string> = {
  past: 'Прошло',
  current: 'Идёт сейчас',
  upcoming: '',
};

export type DayTimelineProps = LessonViewProps & {
  day: string;
  now: Moment;
};

type TimelineEntry = { time: string } & (
  | { kind: 'lesson'; lesson: Lesson }
  | { kind: 'window'; window: FreeWindow }
  | { kind: 'now' }
);

/** Lessons of a day from morning to evening. An editor also sees the free time, which adds a lesson. */
export function DayTimeline({
  day,
  now,
  lessons,
  isEditor,
  isBusy,
  showPrices,
  onCreateLesson,
  onEditLesson,
}: DayTimelineProps) {
  const dayLessons = getDayLessons(lessons, day);
  const entries: TimelineEntry[] = dayLessons.map((lesson) => ({ kind: 'lesson', time: lesson.time, lesson }));
  if (day === now.date) {
    entries.push({ kind: 'now', time: minutesToTime(now.minutes) });
  }
  if (isEditor) {
    entries.push(...getDayWindows(lessons, day, now).map((window) => (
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
          return (
            <button
              type="button"
              className="timeline-window"
              key={`window-${from}`}
              onClick={() => onCreateLesson(day, from)}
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
          <TimelineLesson
            key={entry.lesson.id}
            lesson={entry.lesson}
            state={getLessonState(entry.lesson, now)}
            showPrice={showPrices}
            onEdit={isEditor ? onEditLesson : undefined}
          />
        );
      })}
    </div>
  );
}

type TimelineLessonProps = {
  lesson: Lesson;
  state: LessonState;
  showPrice: boolean;
  /** Without it the card is plain text. */
  onEdit?: (lesson: Lesson) => void;
};

function TimelineLesson({ lesson, state, showPrice, onEdit }: TimelineLessonProps) {
  const className = `lesson-card timeline-lesson subject-${lesson.subject}`;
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
          {showPrice && ` · ${formatPriceKopecks(getLessonTotalPriceKopecks(lesson))}`}
        </span>
        {lesson.note && <small>{lesson.note}</small>}
      </span>
      {STATE_LABELS[state] && <span className="timeline-state">{STATE_LABELS[state]}</span>}
    </>
  );

  return onEdit
    ? <button type="button" className={className} data-lesson-id={lesson.id} onClick={() => onEdit(lesson)}>{content}</button>
    : <article className={className} data-lesson-id={lesson.id}>{content}</article>;
}
