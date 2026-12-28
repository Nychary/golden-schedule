import { describe, expect, it } from 'vitest';
import { createOperationQueue } from './operationQueue';

const pause = () => new Promise((resolve) => setTimeout(resolve, 1));

describe('operation queue', () => {
  it('runs operations one after another even when one of them fails', async () => {
    const queue = createOperationQueue();
    const events: string[] = [];

    const first = queue.enqueue(async () => {
      events.push('first started');
      await pause();
      events.push('first finished');
      throw new Error('first failed');
    });
    const second = queue.enqueue(async () => {
      events.push('second started');
      return 'second result';
    });

    await expect(first).rejects.toThrow('first failed');
    await expect(second).resolves.toBe('second result');
    expect(events).toEqual(['first started', 'first finished', 'second started']);
  });

  it('drains operations that were added while it was waiting', async () => {
    const queue = createOperationQueue();
    let isLateOperationDone = false;
    void queue.enqueue(async () => {
      await pause();
      void queue.enqueue(async () => {
        await pause();
        isLateOperationDone = true;
      });
    });

    await queue.drain();

    expect(isLateOperationDone).toBe(true);
  });
});
