import { useState } from 'react';
import { CheckCheck, ChevronLeft, ChevronRight, FileSpreadsheet } from 'lucide-react';
import { addMonths, formatMonthAndYear, getMonthKey, isSameMonth } from './calendarDates';
import { useCurrentMoment } from './currentMoment';
import { downloadFile } from './downloadFile';
import { findUnmarkedLessons, groupByStudent, summarizeIncome } from './income';
import { buildIncomeReport } from './incomeReport';
import { formatPriceKopecks } from './lessonRules';
import { ModalDialog, ModalHeader } from './ModalDialog';
import { formatCount, LESSON_FORMS } from './russianPlural';
import { SUBJECT_LABELS } from './students';
import type { Lesson, LessonMarks } from './types';

const DIALOG_TITLE = 'Доход';

export type IncomeDialogProps = {
  /** All stored lessons; the dialog picks the month. */
  lessons: Lesson[];
  /** The dialog covers the page, so it repeats the message about a failed mark. */
  statusMessage: string;
  isEditor: boolean;
  isBusy: boolean;
  onMarkLessons: (lessons: Lesson[], marks: LessonMarks) => void;
  onClose: () => void;
};

export function IncomeDialog({ lessons, statusMessage, isEditor, isBusy, onMarkLessons, onClose }: IncomeDialogProps) {
  const now = useCurrentMoment();
  const [month, setMonth] = useState(now.date);
  const [status, setStatus] = useState('');
  const monthLessons = lessons.filter((lesson) => isSameMonth(lesson.date, month));
  const unmarkedLessons = findUnmarkedLessons(monthLessons, now);
  const { planned, held, paid, awaiting } = summarizeIncome(monthLessons);
  const totals = [
    { title: 'Проведено', summary: held },
    { title: 'Оплачено', summary: paid },
    { title: 'Ждут оплаты', summary: awaiting },
    { title: 'Всего в расписании', summary: planned },
  ];

  function markAsHeld() {
    const count = formatCount(unmarkedLessons.length, LESSON_FORMS);
    if (window.confirm(`Отметить проведёнными: ${count}?\nЕсли какое-то занятие сорвалось, сними с него отметку.`)) {
      onMarkLessons(unmarkedLessons, { isHeld: true });
    }
  }

  async function downloadReport(reportLessons: Lesson[], fileLabel: string) {
    setStatus('');
    try {
      const { buildWorkbook, SPREADSHEET_MIME_TYPE } = await import('./spreadsheet');
      downloadFile(
        `golden-schedule-${fileLabel}.xlsx`,
        buildWorkbook(buildIncomeReport(reportLessons)),
        SPREADSHEET_MIME_TYPE,
      );
      setStatus(`Файл отправлен в загрузки: ${formatCount(reportLessons.length, LESSON_FORMS)}.`);
    } catch {
      setStatus('Не удалось создать файл. Проверь интернет и попробуй еще раз.');
    }
  }

  return (
    <ModalDialog label={DIALOG_TITLE} onClose={onClose}>
      <section className="lesson-modal income-modal">
        <ModalHeader eyebrow="Учёт уроков" title={DIALOG_TITLE} onClose={onClose} />

        <div className="month-navigation" role="group" aria-label="Месяц">
          <button type="button" className="icon-button" onClick={() => setMonth(addMonths(month, -1))} title="Предыдущий месяц">
            <ChevronLeft size={18} />
          </button>
          <strong className="month-title" aria-live="polite">{formatMonthAndYear(month)}</strong>
          <button type="button" className="icon-button" onClick={() => setMonth(addMonths(month, 1))} title="Следующий месяц">
            <ChevronRight size={18} />
          </button>
        </div>

        <dl className="income-totals">
          {totals.map(({ title, summary }) => (
            <div key={title}>
              <dt>{title}</dt>
              <dd>{formatCount(summary.lessonCount, LESSON_FORMS)}</dd>
              <dd><strong>{formatPriceKopecks(summary.totalPriceKopecks)}</strong></dd>
            </div>
          ))}
        </dl>

        {statusMessage && <p className="auth-error" role="alert">{statusMessage}</p>}

        {unmarkedLessons.length > 0 && (
          <div className="modal-actions">
            <p className="modal-text">
              Прошли, но не отмечены: {formatCount(unmarkedLessons.length, LESSON_FORMS)}
            </p>
            {isEditor && (
              <button type="button" className="secondary-button" onClick={markAsHeld} disabled={isBusy}>
                <CheckCheck size={17} />
                Отметить проведёнными
              </button>
            )}
          </div>
        )}

        {monthLessons.length ? <StudentTable lessons={monthLessons} /> : <p className="modal-text">В этом месяце занятий нет</p>}

        <div className="modal-actions">
          <button
            type="button"
            className="primary-button"
            onClick={() => void downloadReport(monthLessons, getMonthKey(month))}
            disabled={!monthLessons.length}
          >
            <FileSpreadsheet size={17} />
            Excel за месяц
          </button>
          <button
            type="button"
            className="secondary-button"
            onClick={() => void downloadReport(lessons, `all-${now.date}`)}
            disabled={!lessons.length}
          >
            <FileSpreadsheet size={17} />
            Excel за всё время
          </button>
        </div>
        {status && <p className="modal-text" role="status">{status}</p>}
      </section>
    </ModalDialog>
  );
}

function StudentTable({ lessons }: { lessons: Lesson[] }) {
  return (
    <table className="income-table">
      <thead>
        <tr>
          <th scope="col">Адепт</th>
          <th scope="col">Проведено</th>
          <th scope="col">Оплачено</th>
          <th scope="col">Ждёт оплаты</th>
        </tr>
      </thead>
      <tbody>
        {groupByStudent(lessons).map(({ key, student, subject, lessons: studentLessons }) => {
          const { held, paid, awaiting } = summarizeIncome(studentLessons);
          return (
            <tr key={key}>
              <th scope="row">{student}, {SUBJECT_LABELS[subject].toLowerCase()}</th>
              <td>{formatPriceKopecks(held.totalPriceKopecks)}</td>
              <td>{formatPriceKopecks(paid.totalPriceKopecks)}</td>
              <td>{formatPriceKopecks(awaiting.totalPriceKopecks)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
