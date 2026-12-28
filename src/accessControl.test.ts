import { beforeEach, describe, expect, it, vi } from 'vitest';

const supabaseMocks = vi.hoisted(() => ({
  rpc: vi.fn(),
}));

vi.mock('./supabaseClient', () => ({
  supabase: {
    rpc: supabaseMocks.rpc,
  },
}));

import { canEdit, loadCurrentAccessLevel, normalizeAccessLevel } from './accessControl';

describe('access control', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('treats readonly as non-editable', () => {
    expect(normalizeAccessLevel('readonly')).toBe('readonly');
    expect(canEdit('readonly')).toBe(false);
  });

  it('allows editing only to a confirmed editor', () => {
    expect(normalizeAccessLevel('editor')).toBe('editor');
    expect(canEdit('editor')).toBe(true);
    expect(normalizeAccessLevel(null)).toBe('readonly');
    expect(normalizeAccessLevel('unexpected')).toBe('readonly');
  });

  it('loads the current access level from Supabase RPC', async () => {
    supabaseMocks.rpc.mockResolvedValue({ data: 'readonly', error: null });

    await expect(loadCurrentAccessLevel()).resolves.toBe('readonly');
    expect(supabaseMocks.rpc).toHaveBeenCalledWith('current_user_access_level');
  });

  it('throws Supabase RPC errors so the app can fall back to read-only UI', async () => {
    supabaseMocks.rpc.mockResolvedValue({ data: null, error: new Error('role load failed') });

    await expect(loadCurrentAccessLevel()).rejects.toThrow('role load failed');
  });
});
