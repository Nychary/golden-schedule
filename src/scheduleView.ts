import { readStoredChoice, storeChoice } from './storedChoice';
import type { Lesson, LessonMarks } from './types';

export type ScheduleView = 'calendar' | 'rows' | 'day' | 'cabinet';

export const SCHEDULE_VIEWS: ReadonlyArray<{ value: ScheduleView; label: string }> = [
  { value: 'calendar', label: 'Календарь' },
  { value: 'rows', label: 'Строки' },
  { value: 'day', label: 'День' },
  { value: 'cabinet', label: 'Кабинет' },
];

/** What every view needs to show lessons and to report what was chosen in it. */
export type LessonViewProps = {
  /** Lessons of any dates; a view picks the ones it shows. */
  lessons: Lesson[];
  isEditor: boolean;
  /** Changes are not accepted while something is being loaded or saved. */
  isBusy: boolean;
  showPrices: boolean;
  /** While it is set, a chosen time moves this lesson instead of creating a new one. */
  movingLesson?: Lesson;
  onChooseTime: (date: string, time: string) => void;
  onChooseLesson: (lesson: Lesson) => void;
  onMarkLessons: (lessons: Lesson[], marks: LessonMarks) => void;
};

export const DEFAULT_VIEW: ScheduleView = 'calendar';

const VIEW_STORAGE_KEY = 'golden-schedule-view';

export function readStoredView(storage?: Pick<Storage, 'getItem'>) {
  return readStoredChoice(VIEW_STORAGE_KEY, SCHEDULE_VIEWS, DEFAULT_VIEW, storage);
}

export function persistView(view: ScheduleView, storage?: Pick<Storage, 'setItem'>) {
  storeChoice(VIEW_STORAGE_KEY, view, storage);
}
