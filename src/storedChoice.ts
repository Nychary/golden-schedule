function getBrowserStorage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

/** Reads a choice this browser remembers; an unknown value or a blocked storage gives the fallback. */
export function readStoredChoice<Choice extends string>(
  key: string,
  choices: ReadonlyArray<{ value: Choice }>,
  fallback: Choice,
  storage: Pick<Storage, 'getItem'> | undefined = getBrowserStorage(),
): Choice {
  try {
    const storedValue = storage?.getItem(key);
    return choices.find(({ value }) => value === storedValue)?.value ?? fallback;
  } catch {
    return fallback;
  }
}

export function storeChoice(
  key: string,
  value: string,
  storage: Pick<Storage, 'setItem'> | undefined = getBrowserStorage(),
) {
  try {
    storage?.setItem(key, value);
  } catch {
    // The choice still works until the page is closed.
  }
}
