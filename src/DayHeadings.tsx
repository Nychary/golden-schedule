import { formatDayMonth, formatWeekday } from './calendarDates';

/** The column titles of a week, used by the private and the public calendars with their own styles. */
export function DayHeadings({ weekDays, className }: { weekDays: string[]; className: string }) {
  return weekDays.map((day) => (
    <div className={className} key={day}>
      <span>{formatWeekday(day)}</span>
      <strong>{formatDayMonth(day)}</strong>
    </div>
  ));
}
