import { useState } from 'react';
import { Copy } from 'lucide-react';
import { formatDayMonth, formatFullWeekday, formatMonth, formatWeekday, isSameMonth } from './calendarDates';
import { copyToClipboard } from './clipboard';
import { useCurrentMoment, type Moment } from './currentMoment';
import { DayTimeline } from './DayTimeline';
import { groupByStudent, isAwaitingPayment, summarizeIncome } from './income';
import { formatPriceKopecks, getLessonEndTime } from './lessonRules';
import { sortLessons } from './lessons';
import { formatCount, LESSON_FORMS } from './russianPlural';
import {
  describeFreeDays,
  describeLessonStart,
  findNextLesson,
  findPreviousLesson,
  getLessonState,
  summarizeLessons,
} from './scheduleOverview';
import type { LessonViewProps } from './scheduleView';
import { SUBJECT_LABELS } from './students';
import type { Lesson } from './types';

const COMING_LESSONS_COUNT = 5;

export type CabinetProps = LessonViewProps & { weekDays: string[] };

/** The start page of a working day: what is next, what is left today and how the month is going. */
export function Cabinet({ weekDays, ...lessonProps }: CabinetProps) {
  const now = useCurrentMoment();
  const { lessons, isEditor, showPrices, onChooseLesson } = lessonProps;

  return (
    <div className="cabinet">
      <div className="cabinet-column">
        <NextLesson lessons={lessons} now={now} onEdit={isEditor ? onChooseLesson : undefined} />
        <section className="view-panel" aria-label="План на сегодня">
          <h2>Сегодня, {formatFullWeekday(now.date)}</h2>
          <DayTimeline day={now.date} now={now} {...lessonProps} />
        </section>
      </div>
      <div className="cabinet-column">
        <AwaitingPayments {...lessonProps} />
        <ComingLessons lessons={lessons} now={now} />
        <MonthTotals lessons={lessons} now={now} showPrices={showPrices} />
        <FreeTime key={weekDays[0]} lessons={lessons} weekDays={weekDays} now={now} />
      </div>
    </div>
  );
}

type CabinetSectionProps = { lessons: Lesson[]; now: Moment };

function NextLesson({ lessons, now, onEdit }: CabinetSectionProps & { onEdit?: (lesson: Lesson) => void }) {
  const lesson = findNextLesson(lessons, now);
  if (!lesson) {
    return (
      <section className="view-panel next-lesson" aria-label="Следующее занятие">
        <h2>Впереди занятий нет</h2>
      </section>
    );
  }

  const isRunning = getLessonState(lesson, now) === 'current';
  const previousLesson = findPreviousLesson(lessons, lesson);

  return (
    <section className="view-panel next-lesson" aria-label="Следующее занятие">
      <p>{isRunning ? 'Контракт' : 'Следующий контракт'} {describeLessonStart(lesson, now)}</p>
      <h2>{lesson.student}, {SUBJECT_LABELS[lesson.subject].toLowerCase()}</h2>
      <p className="next-lesson-time">{lesson.time}–{getLessonEndTime(lesson)}</p>
      {lesson.topic && <p>Тема: {lesson.topic}</p>}
      {lesson.note && <p>{lesson.note}</p>}
      {previousLesson && (
        <p>
          Прошлое занятие {[
            formatDayMonth(previousLesson.date),
            [previousLesson.topic, previousLesson.note].filter(Boolean).join('. '),
          ].filter(Boolean).join(': ')}
        </p>
      )}
      {previousLesson?.homework && <p>Задано: {previousLesson.homework}</p>}
      {onEdit && (
        <button type="button" className="primary-button" onClick={() => onEdit(lesson)}>Открыть урок</button>
      )}
    </section>
  );
}

/** Everybody who owes for held lessons of any month; the button settles all of them at once. */
function AwaitingPayments({ lessons, isEditor, isBusy, showPrices, onMarkLessons }: LessonViewProps) {
  const groups = groupByStudent(sortLessons(lessons.filter(isAwaitingPayment)));
  if (!groups.length) {
    return null;
  }

  return (
    <section className="view-panel" aria-label="Ждут оплаты">
      <h2>Ждут оплаты</h2>
      <ul className="payment-list">
        {groups.map(({ key, student, subject, lessons: unpaidLessons }) => {
          const { lessonCount, totalPriceKopecks } = summarizeLessons(unpaidLessons);
          const count = formatCount(lessonCount, LESSON_FORMS);
          const settle = () => {
            if (window.confirm(`${student}: отметить оплаченными ${count}?`)) {
              onMarkLessons(unpaidLessons, { isPaid: true });
            }
          };
          return (
            <li key={key}>
              <span>
                <strong>{student}, {SUBJECT_LABELS[subject].toLowerCase()}</strong>
                <span>{count}{showPrices && `, ${formatPriceKopecks(totalPriceKopecks)}`}</span>
              </span>
              {isEditor && (
                <button type="button" className="secondary-button" onClick={settle} disabled={isBusy}>Оплачено</button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ComingLessons({ lessons, now }: CabinetSectionProps) {
  const comingLessons = sortLessons(lessons.filter((lesson) => lesson.date > now.date)).slice(0, COMING_LESSONS_COUNT);

  return (
    <section className="view-panel" aria-label="После сегодняшнего дня">
      <h2>Дальше</h2>
      {comingLessons.length ? (
        <dl className="cabinet-list">
          {comingLessons.map((lesson) => (
            <div key={lesson.id}>
              <dt>{formatWeekday(lesson.date)}, {formatDayMonth(lesson.date)}, {lesson.time}</dt>
              <dd>{lesson.student}, {SUBJECT_LABELS[lesson.subject].toLowerCase()}</dd>
            </div>
          ))}
        </dl>
      ) : <p>Занятий пока нет</p>}
    </section>
  );
}

/** The large number counts the lessons whose time has passed, so it is right even without marks. */
function MonthTotals({ lessons, now, showPrices }: CabinetSectionProps & { showPrices: boolean }) {
  const monthLessons = lessons.filter((lesson) => isSameMonth(lesson.date, now.date));
  const month = summarizeLessons(monthLessons);
  const past = summarizeLessons(monthLessons.filter((lesson) => getLessonState(lesson, now) === 'past'));
  const { held, paid } = summarizeIncome(monthLessons);
  const describe = ({ lessonCount, totalPriceKopecks }: typeof month) => (
    showPrices ? formatPriceKopecks(totalPriceKopecks) : formatCount(lessonCount, LESSON_FORMS)
  );

  return (
    <section className="view-panel" aria-label="Итог месяца">
      <h2>Прошло за {formatMonth(now.date)}</h2>
      <p className="month-total">
        {describe(past)}
      </p>
      <progress value={past.lessonCount} max={Math.max(month.lessonCount, 1)} aria-label="Доля прошедших занятий" />
      <p>
        {showPrices
          ? `${formatCount(past.lessonCount, LESSON_FORMS)} из ${month.lessonCount}, за весь месяц ${formatPriceKopecks(month.totalPriceKopecks)}`
          : `Всего за месяц ${formatCount(month.lessonCount, LESSON_FORMS)}`}
      </p>
      {(held.lessonCount > 0 || paid.lessonCount > 0) && (
        <dl className="cabinet-list">
          <div><dt>Проведено</dt><dd>{describe(held)}</dd></div>
          <div><dt>Оплачено</dt><dd>{describe(paid)}</dd></div>
        </dl>
      )}
    </section>
  );
}

function FreeTime({ lessons, now, weekDays }: CabinetSectionProps & { weekDays: string[] }) {
  const [status, setStatus] = useState('');
  const lastDay = weekDays[weekDays.length - 1];
  const freeDays = describeFreeDays(lessons, weekDays, now).map(({ day, windows }) => ({
    day: `${formatWeekday(day)}, ${formatDayMonth(day)}`,
    windows,
  }));

  async function copyFreeTime() {
    const lines = freeDays.map(({ day, windows }) => `${day}: ${windows.join(', ')}`);
    const isCopied = await copyToClipboard(['Свободное время', ...lines].join('\n'));
    setStatus(isCopied ? 'Скопировано' : 'Не удалось скопировать, выдели текст вручную');
  }

  return (
    <section className="view-panel" aria-label="Свободное время">
      <h2>Свободно {formatDayMonth(weekDays[0])}–{formatDayMonth(lastDay)}</h2>
      {freeDays.length ? (
        <>
          <dl className="cabinet-list">
            {freeDays.map(({ day, windows }) => (
              <div key={day}>
                <dt>{day}</dt>
                <dd>{windows.map((window) => <span key={window}>{window}</span>)}</dd>
              </div>
            ))}
          </dl>
          <button type="button" className="primary-button" onClick={() => void copyFreeTime()}>
            <Copy size={17} />
            Скопировать для родителей
          </button>
        </>
      ) : <p>{lastDay < now.date ? 'Эта неделя уже прошла' : 'Свободных окон нет'}</p>}
      {status && <p role="status">{status}</p>}
    </section>
  );
}
