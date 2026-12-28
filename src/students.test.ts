import { describe, expect, it } from 'vitest';
import { matchesName } from './students';

describe('students', () => {
  it.each([
    ['', true],
    ['артем', true],
    ['  Семёнов арт ', true],
    ['СЕМЕНОВ', true],
    ['артур', false],
  ])('looks for "%s" in a name', (query, isFound) => {
    expect(matchesName({ firstName: 'Артём', lastName: 'Семенов' }, query)).toBe(isFound);
  });
});
