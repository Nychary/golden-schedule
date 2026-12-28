# План: учёт уроков

1. База: новые столбцы, запрет отрицательной цены адепта, функция `restore_schedule`. Сначала проверки в `check-database.sh`.
2. `scheduleStorage.ts`: `createLessons`, `updateLessons`, `createStudent`, `saveStudentPrice`, `restoreSchedule` вместо общего `upsert`.
3. `useScheduleData.ts`: сохранение только изменённых полей, отметки, исчезнувшие записи, восстановление.
4. `income.ts`: итоги месяца и долги. Форма урока, отметки в видах, кабинет.
5. `IncomeDialog.tsx` и `spreadsheet.ts`: таблица и файл `.xlsx`. Архив собирает `fflate`, она загружается только при выгрузке.
6. `scheduleBackup.ts` и `BackupDialog.tsx`: разбор файла, сравнение, восстановление.
7. Перенос урока нажатием и поиск адептов.
8. Проверка: `npm run check`, `npm run build`, `check-database.sh`, старая база, браузер на компьютере и телефоне, открытие файла в табличном редакторе.
