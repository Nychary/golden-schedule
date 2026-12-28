import { Cabinet } from './Cabinet';
import { DayAgenda } from './DayAgenda';
import type { LessonViewProps, ScheduleView } from './scheduleView';
import type { Lesson } from './types';
import { WeekCalendar } from './WeekCalendar';
import { WeekRows } from './WeekRows';

export type ScheduleViewsProps = LessonViewProps & {
  view: ScheduleView;
  weekDays: string[];
  selectedDay: string;
  isLoading: boolean;
  areLessonsLoaded: boolean;
  onSelectDay: (day: string) => void;
  onMoveLesson: (lesson: Lesson, date: string, time: string) => void;
};

/** Shows the lessons in the chosen view. */
export function ScheduleViews({
  view,
  weekDays,
  selectedDay,
  isLoading,
  areLessonsLoaded,
  onSelectDay,
  onMoveLesson,
  ...lessonProps
}: ScheduleViewsProps) {
  if (view === 'calendar') {
    return <WeekCalendar weekDays={weekDays} isLoading={isLoading} onMoveLesson={onMoveLesson} {...lessonProps} />;
  }
  // These views name the free time, which would be wrong before the lessons arrive or when loading failed.
  if (!areLessonsLoaded) {
    return <p className="view-panel">Расписание ещё не загружено</p>;
  }
  if (view === 'rows') {
    return <WeekRows weekDays={weekDays} onMoveLesson={onMoveLesson} {...lessonProps} />;
  }
  if (view === 'day') {
    return <DayAgenda weekDays={weekDays} selectedDay={selectedDay} onSelectDay={onSelectDay} {...lessonProps} />;
  }
  return <Cabinet weekDays={weekDays} {...lessonProps} />;
}
