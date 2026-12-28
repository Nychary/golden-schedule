import { expect, it } from 'vitest';
import { formatCount, STUDENT_FORMS } from './russianPlural';

it.each([
  [0, '0 адептов'],
  [1, '1 адепт'],
  [2, '2 адепта'],
  [5, '5 адептов'],
  [11, '11 адептов'],
  [21, '21 адепт'],
  [112, '112 адептов'],
])('puts the noun after %i into the right form', (count, expected) => {
  expect(formatCount(count, STUDENT_FORMS)).toBe(expected);
});
