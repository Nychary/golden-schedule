export type OperationQueue = {
  /** Runs the operation after all earlier ones have settled; a failed operation does not stop the queue. */
  enqueue: <Result>(operation: () => Promise<Result>) => Promise<Result>;
  /** Resolves when the queue is empty, including operations added while waiting. */
  drain: () => Promise<void>;
};

/** Keeps writes in the order the user made them, so a slow earlier save cannot overwrite a later one. */
export function createOperationQueue(): OperationQueue {
  let tail: Promise<unknown> = Promise.resolve();

  return {
    enqueue(operation) {
      const attempt = tail.then(operation);
      tail = attempt.then(
        () => undefined,
        () => undefined,
      );
      return attempt;
    },
    async drain() {
      let observedTail: Promise<unknown>;
      do {
        observedTail = tail;
        await observedTail;
      } while (observedTail !== tail);
    },
  };
}
