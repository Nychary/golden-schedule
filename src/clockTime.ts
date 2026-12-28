/** Lesson times are `HH:MM` strings; this module owns the conversion to minutes since midnight and back. */

const MINUTES_IN_HOUR = 60;

export function getHourPart(time: string) {
  return time.slice(0, 2);
}

export function getMinutePart(time: string) {
  return time.slice(3, 5);
}

export function composeTime(hour: string, minutes: string) {
  return `${hour}:${minutes}`;
}

export function isValidTime(time: string) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
}

export function timeToMinutes(time: string) {
  return Number(getHourPart(time)) * MINUTES_IN_HOUR + Number(getMinutePart(time));
}

export function minutesToTime(totalMinutes: number) {
  const hours = String(Math.floor(totalMinutes / MINUTES_IN_HOUR)).padStart(2, '0');
  const minutes = String(totalMinutes % MINUTES_IN_HOUR).padStart(2, '0');
  return composeTime(hours, minutes);
}

/** The full hour a time belongs to: `15:30` becomes `15:00`. */
export function toFullHour(time: string) {
  return composeTime(getHourPart(time), '00');
}
