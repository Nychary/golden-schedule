import { supabase } from './supabaseClient';

/**
 * Decides what the interface offers. The database enforces the same rule through its own policies,
 * so hiding a button here is a convenience, not a protection.
 */
export type AccessLevel = 'editor' | 'readonly';

/** Anything but a confirmed editor may only look. */
export function normalizeAccessLevel(accessLevel: unknown): AccessLevel {
  return accessLevel === 'editor' ? 'editor' : 'readonly';
}

export function canEdit(accessLevel: AccessLevel) {
  return accessLevel === 'editor';
}

export async function loadCurrentAccessLevel(): Promise<AccessLevel> {
  if (!supabase) {
    return 'editor';
  }

  const { data, error } = await supabase.rpc('current_user_access_level') as { data: unknown; error: Error | null };

  if (error) {
    throw error;
  }

  return normalizeAccessLevel(data);
}
