import { formatWeekday } from './calendarDates';
import { groupByStudent, summarizeIncome } from './income';
import { getLessonEndTime, getLessonTotalPriceKopecks } from './lessonRules';
import { sortLessons } from './lessons';
import type { Cell, Sheet } from './spreadsheet';
import { SUBJECT_LABELS } from './students';
import type { Lesson } from './types';

/** Lessons and totals of students as the two sheets of a spreadsheet. */
export function buildIncomeReport(lessons: Lesson[]): Sheet[] {
  return [
    {
      name: 'Занятия',
      columns: [
        { title: 'Дата', width: 12 },
        { title: 'День', width: 6 },
        { title: 'Начало', width: 8 },
        { title: 'Конец', width: 8 },
        { title: 'Адепт', width: 24 },
        { title: 'Предмет', width: 14 },
        { title: 'Цена, мора', width: 12 },
        { title: 'Проведён', width: 11 },
        { title: 'Оплачен', width: 11 },
        { title: 'Тема', width: 34 },
        { title: 'Домашнее задание', width: 34 },
        { title: 'Заметка', width: 34 },
      ],
      rows: sortLessons(lessons).map((lesson): Cell[] => [
        { date: lesson.date },
        formatWeekday(lesson.date),
        lesson.time,
        getLessonEndTime(lesson),
        lesson.student,
        SUBJECT_LABELS[lesson.subject],
        toMora(getLessonTotalPriceKopecks(lesson)),
        lesson.isHeld ? 'да' : '',
        lesson.isPaid ? 'да' : '',
        lesson.topic,
        lesson.homework,
        lesson.note,
      ]),
    },
    {
      name: 'Итоги',
      columns: [
        { title: 'Адепт', width: 24 },
        { title: 'Предмет', width: 14 },
        { title: 'Занятий', width: 10 },
        { title: 'Проведено', width: 11 },
        { title: 'Проведено, мора', width: 17 },
        { title: 'Оплачено, мора', width: 17 },
        { title: 'Ждёт оплаты, мора', width: 19 },
      ],
      rows: groupByStudent(lessons).map(({ student, subject, lessons: studentLessons }): Cell[] => {
        const { planned, held, paid, awaiting } = summarizeIncome(studentLessons);
        return [
          student,
          SUBJECT_LABELS[subject],
          planned.lessonCount,
          held.lessonCount,
          toMora(held.totalPriceKopecks),
          toMora(paid.totalPriceKopecks),
          toMora(awaiting.totalPriceKopecks),
        ];
      }),
    },
  ];
}

function toMora(kopecks: number) {
  return kopecks / 100;
}
