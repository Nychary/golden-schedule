import { useEffect, useState } from 'react';
import { toIsoDate } from './calendarDates';
import { timeToMinutes } from './clockTime';
import type { Lesson } from './types';

const MILLISECONDS_IN_MINUTE = 60_000;

/** A minute of a calendar day in the user's time zone. */
export type Moment = { date: string; minutes: number };

export function toMoment(now: Date): Moment {
  return { date: toIsoDate(now), minutes: now.getHours() * 60 + now.getMinutes() };
}

/** A lesson that starts in the current minute has already begun. */
export function hasLessonStarted(lesson: Pick<Lesson, 'date' | 'time'>, now: Moment) {
  return lesson.date < now.date || (lesson.date === now.date && timeToMinutes(lesson.time) <= now.minutes);
}

/** The current minute. The component renders again at the beginning of every next one. */
export function useCurrentMoment() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    // Counted from the clock and not from the last tick: timers run late in a background tab.
    const untilNextMinute = MILLISECONDS_IN_MINUTE - (Date.now() % MILLISECONDS_IN_MINUTE);
    const timer = setTimeout(() => setNow(new Date()), untilNextMinute);
    return () => clearTimeout(timer);
  }, [now]);

  return toMoment(now);
}
