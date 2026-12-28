import { getPublicScheduleHash, isPublicScheduleToken } from './publicScheduleRoute';
import { supabase } from './supabaseClient';

/** Both token requests reject only with these texts, so callers can show the error message as it is. */
const GET_SHARE_ERROR = 'Не удалось получить ссылку';
const ROTATE_SHARE_ERROR = 'Не удалось обновить ссылку';

async function requestShareToken(
  rpcName: 'get_or_create_public_schedule_share' | 'rotate_public_schedule_share',
  safeMessage: string,
) {
  try {
    const result = await supabase?.rpc(rpcName) as { data: unknown; error: unknown } | undefined;
    if (result && !result.error && isPublicScheduleToken(result.data)) {
      return result.data;
    }
  } catch {
    // Reported below without the original text, which may describe the database.
  }
  throw new Error(safeMessage);
}

export function getOrCreatePublicScheduleToken() {
  return requestShareToken('get_or_create_public_schedule_share', GET_SHARE_ERROR);
}

/** Revokes the current link at once and returns the token of the new one. */
export function rotatePublicScheduleToken() {
  return requestShareToken('rotate_public_schedule_share', ROTATE_SHARE_ERROR);
}

export function buildPublicScheduleUrl(
  token: string,
  location: Pick<Location, 'origin' | 'pathname'> = window.location,
) {
  const pathnameParts = location.pathname.split('/').filter(Boolean);
  // An editor may be on .../index.html; the link must point at the directory.
  if (/\.html?$/i.test(pathnameParts[pathnameParts.length - 1] ?? '')) {
    pathnameParts.pop();
  }
  const pathname = pathnameParts.length ? `/${pathnameParts.join('/')}/` : '/';
  return `${location.origin.replace(/\/$/, '')}${pathname}${getPublicScheduleHash(token)}`;
}
