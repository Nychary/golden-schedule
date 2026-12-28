import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_VIEW, persistView, readStoredView, SCHEDULE_VIEWS } from './scheduleView';

describe('schedule view preference', () => {
  it('opens the calendar until another known view is chosen', () => {
    expect(DEFAULT_VIEW).toBe('calendar');
    expect(readStoredView({ getItem: () => null })).toBe('calendar');
    expect(readStoredView({ getItem: () => 'timeline' })).toBe('calendar');
    for (const { value } of SCHEDULE_VIEWS) {
      expect(readStoredView({ getItem: () => value })).toBe(value);
    }
  });

  it('stores the choice and survives a blocked storage', () => {
    const setItem = vi.fn();
    persistView('day', { setItem });
    expect(setItem).toHaveBeenCalledWith('golden-schedule-view', 'day');

    const blocked = () => { throw new Error('blocked'); };
    expect(readStoredView({ getItem: blocked })).toBe('calendar');
    expect(() => persistView('day', { setItem: blocked })).not.toThrow();
  });
});
