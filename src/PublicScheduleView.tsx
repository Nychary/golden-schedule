import { useEffect, useMemo, useState } from 'react';
import {
  addDays,
  addWeeks,
  formatDayMonth,
  getWeekDays,
  startOfWeek,
  toIsoDate,
} from './calendarDates';
import { DayHeadings } from './DayHeadings';
import { LessonSummary } from './LessonSummary';
import {
  loadPublicScheduleWeek,
  PublicScheduleLoadError,
  PublicScheduleUnavailableError,
  type PublicLesson,
} from './publicScheduleStorage';
import { getLessonCardStyle, getSlotKey, groupLessonsBySlot, HOUR_ROWS } from './scheduleGrid';
import { applyTheme } from './theme';

const REFRESH_INTERVAL_MS = 15_000;
const LOADING_TEXT = 'Загрузка расписания…';

const getCurrentDate = () => new Date();

export type PublicScheduleViewProps = {
  /** `null` means that the link is damaged. */
  token: string | null;
  /** Must be a stable function: a new one restarts loading. */
  now?: () => Date;
  loadWeek?: typeof loadPublicScheduleWeek;
};

/** The read-only schedule behind a public link. It is always light and does not touch the saved theme. */
export function PublicScheduleView({
  token,
  now = getCurrentDate,
  loadWeek = loadPublicScheduleWeek,
}: PublicScheduleViewProps) {
  useEffect(() => applyTheme('light'), []);

  // The key drops all data of the previous link when another one is opened in the same tab.
  return token ? <PublicSchedule key={token} token={token} now={now} loadWeek={loadWeek} /> : <UnavailableLink />;
}

function PublicSchedule({ token, now, loadWeek }: Required<PublicScheduleViewProps> & { token: string }) {
  const [currentWeekStart, setCurrentWeekStart] = useState(() => startOfWeek(toIsoDate(now())));
  const [weekStart, setWeekStart] = useState(currentWeekStart);
  const [loadedWeek, setLoadedWeek] = useState<{ weekStart: string; lessons: PublicLesson[] } | null>(null);
  const [isUnavailable, setIsUnavailable] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryNumber, setRetryNumber] = useState(0);
  const isWeekLoaded = loadedWeek?.weekStart === weekStart;

  function showWeek(nextWeekStart: string) {
    setWeekStart(nextWeekStart);
    setLoadError(null);
  }

  function retry() {
    setLoadError(null);
    setRetryNumber((number) => number + 1);
  }

  useEffect(() => {
    if (isUnavailable) {
      return;
    }

    let isActive = true;
    let lastRequest = 0;
    let lastAppliedRequest = 0;

    async function refresh() {
      // The page may stay open past Sunday midnight, and the server refuses to show past weeks.
      const calendarWeekStart = startOfWeek(toIsoDate(now()));
      setCurrentWeekStart(calendarWeekStart);
      if (weekStart < calendarWeekStart) {
        setWeekStart(calendarWeekStart);
        setLoadError(null);
        return;
      }

      lastRequest += 1;
      const request = lastRequest;
      // Slow answers may overlap. An answer is used unless a newer one has already been shown.
      const isWanted = () => isActive && request > lastAppliedRequest;

      try {
        const lessons = await loadWeek(token, weekStart);
        if (isWanted()) {
          lastAppliedRequest = request;
          setLoadedWeek({ weekStart, lessons });
          setLoadError(null);
        }
      } catch (error) {
        if (!isWanted()) {
          return;
        }
        if (error instanceof PublicScheduleUnavailableError) {
          setIsUnavailable(true);
        } else {
          setLoadError(error instanceof PublicScheduleLoadError ? error.message : 'Не удалось загрузить расписание');
        }
      }
    }

    function refreshIfVisible() {
      if (document.visibilityState !== 'hidden') {
        void refresh();
      }
    }

    void refresh();
    const intervalId = window.setInterval(refreshIfVisible, REFRESH_INTERVAL_MS);
    window.addEventListener('focus', refreshIfVisible);
    document.addEventListener('visibilitychange', refreshIfVisible);

    return () => {
      isActive = false;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refreshIfVisible);
      document.removeEventListener('visibilitychange', refreshIfVisible);
    };
  }, [isUnavailable, loadWeek, now, retryNumber, token, weekStart]);

  if (isUnavailable) {
    return <UnavailableLink />;
  }

  if (!loadedWeek) {
    return (
      <main className="public-schedule-page public-schedule-state" data-theme="light">
        {loadError ? (
          <section role="alert">
            <h1>{loadError}</h1>
            <button className="public-retry-button" type="button" onClick={retry}>Повторить</button>
          </section>
        ) : (
          <section aria-live="polite">
            <p>{LOADING_TEXT}</p>
          </section>
        )}
      </main>
    );
  }

  const statusText = getStatusText(isWeekLoaded, loadError);

  return (
    <main className="public-schedule-page" data-theme="light">
      <section className="public-schedule-panel" aria-label="Расписание на неделю">
        <header className="public-schedule-header">
          <div>
            <p>Расписание</p>
            <h1>{formatDayMonth(weekStart)} — {formatDayMonth(addDays(weekStart, 6))}</h1>
          </div>
          <nav className="public-week-controls" aria-label="Навигация по неделям">
            <button
              type="button"
              className="public-week-button"
              title="Предыдущая неделя"
              aria-label="Предыдущая неделя"
              disabled={weekStart <= currentWeekStart}
              onClick={() => showWeek(addWeeks(weekStart, -1))}
            >
              ←
            </button>
            <button type="button" className="public-today-button" onClick={() => showWeek(currentWeekStart)}>
              Сегодня
            </button>
            <button
              type="button"
              className="public-week-button"
              title="Следующая неделя"
              aria-label="Следующая неделя"
              onClick={() => showWeek(addWeeks(weekStart, 1))}
            >
              →
            </button>
          </nav>
        </header>

        {statusText && <p className="public-refresh-status" role="status">{statusText}</p>}
        {isWeekLoaded && !loadedWeek.lessons.length && (
          <p className="public-empty-week">На этой неделе занятий нет</p>
        )}

        <PublicCalendar weekStart={weekStart} lessons={loadedWeek.lessons} />
      </section>
    </main>
  );
}

function PublicCalendar({ weekStart, lessons }: { weekStart: string; lessons: PublicLesson[] }) {
  const weekDays = useMemo(() => getWeekDays(weekStart), [weekStart]);
  const lessonsBySlot = useMemo(() => groupLessonsBySlot(lessons), [lessons]);

  return (
    <section className="public-calendar" aria-label="Недельное расписание">
      <div className="public-calendar-grid public-calendar-header">
        <div className="public-time-heading">Время</div>
        <DayHeadings weekDays={weekDays} className="public-day-heading" />
      </div>

      {HOUR_ROWS.map((rowTime) => (
        <div className="public-calendar-grid public-calendar-row" key={rowTime}>
          <div className="public-time-cell">{rowTime}</div>
          {weekDays.map((day) => (
            <div className="public-slot" key={day}>
              {lessonsBySlot[getSlotKey(day, rowTime)]?.map((lesson) => (
                <article
                  className={`public-lesson-card subject-${lesson.subject}`}
                  key={`${lesson.time}-${lesson.studentLabel}`}
                  style={getLessonCardStyle(lesson)}
                >
                  <LessonSummary lesson={lesson} studentName={lesson.studentLabel} />
                </article>
              ))}
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}

function UnavailableLink() {
  return (
    <main className="public-schedule-page public-schedule-state" data-theme="light">
      <section role="alert">
        <h1>Ссылка больше не действует</h1>
        <p>Попросите Ладу прислать новую ссылку на расписание.</p>
      </section>
    </main>
  );
}

/** A failed refresh of a visible week is a minor note; a week that never loaded needs the full error. */
function getStatusText(isWeekLoaded: boolean, loadError: string | null) {
  if (isWeekLoaded) {
    return loadError && 'Не удалось обновить';
  }
  return loadError ?? LOADING_TEXT;
}
