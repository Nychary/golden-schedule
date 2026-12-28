const pluralRules = new Intl.PluralRules('ru-RU');

/** Forms for 1, 2 and 5 items: `['урок', 'урока', 'уроков']`. */
export type PluralForms = readonly [one: string, few: string, many: string];

export const LESSON_FORMS: PluralForms = ['занятие', 'занятия', 'занятий'];
export const STUDENT_FORMS: PluralForms = ['адепт', 'адепта', 'адептов'];

/** Joins a whole number with the noun form Russian grammar requires: `1 адепт`, `2 адепта`, `5 адептов`. */
export function formatCount(count: number, [one, few, many]: PluralForms) {
  const category = pluralRules.select(count);
  const form = category === 'one' ? one : category === 'few' ? few : many;
  return `${count} ${form}`;
}
