import { beforeEach, describe, expect, it, vi } from 'vitest';

const supabaseMocks = vi.hoisted(() => ({
  rpc: vi.fn(),
}));

vi.mock('./supabaseClient', () => ({
  supabase: {
    rpc: supabaseMocks.rpc,
  },
}));

import {
  buildPublicScheduleUrl,
  getOrCreatePublicScheduleToken,
  rotatePublicScheduleToken,
} from './scheduleShareStorage';

const token = '123e4567-e89b-42d3-a456-426614174000';

describe('schedule share storage', () => {
  beforeEach(() => {
    supabaseMocks.rpc.mockReset();
  });

  it('gets the active UUID through the zero-argument share RPC', async () => {
    supabaseMocks.rpc.mockResolvedValue({ data: token, error: null });

    await expect(getOrCreatePublicScheduleToken()).resolves.toBe(token);
    expect(supabaseMocks.rpc).toHaveBeenCalledOnce();
    expect(supabaseMocks.rpc).toHaveBeenCalledWith('get_or_create_public_schedule_share');
  });

  it.each([
    [{ data: null, error: null }],
    [{ data: 'not-a-uuid', error: null }],
    [{ data: null, error: { message: 'private database detail' } }],
  ])('hides invalid get/create responses behind the safe message', async (response) => {
    supabaseMocks.rpc.mockResolvedValue(response);

    await expect(getOrCreatePublicScheduleToken()).rejects.toThrow(
      'Не удалось получить ссылку',
    );
  });

  it('rotates the UUID through the zero-argument share RPC', async () => {
    supabaseMocks.rpc.mockResolvedValue({ data: token, error: null });

    await expect(rotatePublicScheduleToken()).resolves.toBe(token);
    expect(supabaseMocks.rpc).toHaveBeenCalledOnce();
    expect(supabaseMocks.rpc).toHaveBeenCalledWith('rotate_public_schedule_share');
  });

  it.each([
    [{ data: null, error: null }],
    [{ data: 'not-a-uuid', error: null }],
    [{ data: null, error: { message: 'private database detail' } }],
  ])('hides invalid rotation responses behind the safe message', async (response) => {
    supabaseMocks.rpc.mockResolvedValue(response);

    await expect(rotatePublicScheduleToken()).rejects.toThrow(
      'Не удалось обновить ссылку',
    );
  });

  it('builds a hash URL below the deployed application path', () => {
    expect(buildPublicScheduleUrl(token, {
      origin: 'https://schedule.example',
      pathname: '/app/',
    })).toBe(`https://schedule.example/app/#/schedule/${token}`);
  });

  it('drops a document file name so the copied link stays openable', () => {
    expect(buildPublicScheduleUrl(token, {
      origin: 'https://schedule.example',
      pathname: '/app/index.html',
    })).toBe(`https://schedule.example/app/#/schedule/${token}`);

    expect(buildPublicScheduleUrl(token, {
      origin: 'https://schedule.example',
      pathname: '/index.html',
    })).toBe(`https://schedule.example/#/schedule/${token}`);
  });

  it('keeps a directory whose name merely ends with html', () => {
    expect(buildPublicScheduleUrl(token, {
      origin: 'https://schedule.example',
      pathname: '/my-html/',
    })).toBe(`https://schedule.example/my-html/#/schedule/${token}`);
  });
});
