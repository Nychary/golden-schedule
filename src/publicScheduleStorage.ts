import { supabase } from './supabaseClient';
import type { Lesson, Subject } from './types';

const LOAD_ERROR = 'Не удалось загрузить расписание';

/** What a visitor without an account may see: no prices, no notes, no lesson ids. */
export type PublicLesson = Pick<Lesson, 'subject' | 'date' | 'time' | 'durationMinutes'> & {
  studentLabel: string;
};

/** The link was revoked or never existed, so asking again is pointless. */
export class PublicScheduleUnavailableError extends Error {}

/** Any other failure; a later attempt may succeed. The message is safe to show. */
export class PublicScheduleLoadError extends Error {}

type PublicLessonRow = {
  student_label: string;
  subject: Subject;
  lesson_date: string;
  lesson_time: string;
  duration_minutes: Lesson['durationMinutes'];
};

type PublicWeekResponse = {
  data: PublicLessonRow[] | null;
  error: { message: string } | null;
};

export async function loadPublicScheduleWeek(token: string, weekStart: string): Promise<PublicLesson[]> {
  if (!supabase) {
    throw new PublicScheduleLoadError(LOAD_ERROR);
  }

  let response: PublicWeekResponse;
  try {
    response = await supabase.rpc('get_public_schedule_week', {
      p_token: token,
      p_week_start: weekStart,
    }) as PublicWeekResponse;
  } catch {
    throw new PublicScheduleLoadError(LOAD_ERROR);
  }

  const { data, error } = response;
  if (error) {
    throw error.message.includes('public_schedule_unavailable')
      ? new PublicScheduleUnavailableError('Ссылка больше не действует')
      : new PublicScheduleLoadError(LOAD_ERROR);
  }

  return (data ?? []).map((row) => ({
    studentLabel: row.student_label,
    subject: row.subject,
    date: row.lesson_date,
    // Postgres returns HH:MM:SS.
    time: row.lesson_time.slice(0, 5),
    durationMinutes: row.duration_minutes,
  }));
}
