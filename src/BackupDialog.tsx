import { type ChangeEvent, useState } from 'react';
import { Download, History, Upload } from 'lucide-react';
import { formatNumericDate, toIsoDate } from './calendarDates';
import { minutesToTime } from './clockTime';
import { toMoment } from './currentMoment';
import { downloadFile } from './downloadFile';
import { ModalDialog, ModalHeader } from './ModalDialog';
import { describeLessonSaveError } from './lessonRules';
import { formatCount, LESSON_FORMS, STUDENT_FORMS } from './russianPlural';
import {
  compareRecords,
  getBackupFileName,
  parseBackup,
  serializeBackup,
  UnusableBackupError,
  type ScheduleContents,
} from './scheduleBackup';
import type { Lesson, Student } from './types';

const DIALOG_TITLE = 'Резервная копия';

export type BackupDialogProps = {
  /** Reads the stored data anew: the page may show an outdated or partly loaded schedule. */
  onLoad: () => Promise<ScheduleContents>;
  /** Rejects when the replacement was refused or its result is unknown. */
  onRestore: (contents: ScheduleContents) => Promise<void>;
  onClose: () => void;
};

export function BackupDialog({ onLoad, onRestore, onClose }: BackupDialogProps) {
  const [isRestoring, setIsRestoring] = useState(false);

  return (
    <ModalDialog label={DIALOG_TITLE} onClose={onClose} isCloseBlocked={isRestoring}>
      <section className="lesson-modal backup-modal">
        <ModalHeader eyebrow="Сохранение данных" title={DIALOG_TITLE} onClose={onClose} isCloseBlocked={isRestoring} />
        <BackupDownload onLoad={onLoad} />
        <BackupRestoring onLoad={onLoad} onRestore={onRestore} onBusyChange={setIsRestoring} />
      </section>
    </ModalDialog>
  );
}

function BackupDownload({ onLoad }: Pick<BackupDialogProps, 'onLoad'>) {
  const [status, setStatus] = useState('');
  const [isPreparing, setIsPreparing] = useState(false);

  async function download() {
    setIsPreparing(true);
    setStatus('');
    try {
      const contents = await onLoad();
      saveCopy(contents);
      setStatus(
        `Копия отправлена в загрузки: ${formatCount(contents.lessons.length, LESSON_FORMS)}, `
        + `${formatCount(contents.students.length, STUDENT_FORMS)}.`,
      );
    } catch {
      setStatus('Не удалось создать копию. Проверь интернет и попробуй еще раз.');
    }
    setIsPreparing(false);
  }

  return (
    <>
      <p className="modal-text">
        Файл содержит все занятия, адептов, цены и заметки. Храни его там, где его не увидят посторонние.
      </p>
      <div className="modal-actions">
        <button
          type="button"
          className="primary-button"
          data-initial-focus
          disabled={isPreparing}
          onClick={() => void download()}
        >
          <Download size={17} />
          {isPreparing ? 'Готовлю копию...' : 'Скачать копию'}
        </button>
      </div>
      {status && <p className="modal-text" role="status">{status}</p>}
    </>
  );
}

type ChosenCopy = {
  title: string;
  contents: ScheduleContents;
  /** What the copy was compared with. */
  stored: ScheduleContents;
};

function BackupRestoring({ onLoad, onRestore, onBusyChange }: Omit<BackupDialogProps, 'onClose'> & {
  onBusyChange: (isBusy: boolean) => void;
}) {
  const [copy, setCopy] = useState<ChosenCopy | null>(null);
  const [error, setError] = useState('');
  const [isRestored, setIsRestored] = useState(false);
  const [isBusy, setIsBusy] = useState(false);

  const isAlreadyEqual = copy !== null && isEqual(copy.stored, copy.contents);

  async function run(action: () => Promise<void>, describeError: (problem: unknown) => string) {
    setError('');
    setIsRestored(false);
    setIsBusy(true);
    onBusyChange(true);
    try {
      await action();
    } catch (problem) {
      setCopy(null);
      setError(describeError(problem));
    }
    setIsBusy(false);
    onBusyChange(false);
  }

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    setCopy(null);
    void run(async () => {
      const { createdAt, ...contents } = parseBackup(await file.text());
      setCopy({
        title: `Копия от ${formatNumericDate(toIsoDate(createdAt))}, ${minutesToTime(toMoment(createdAt).minutes)}`,
        contents,
        stored: await onLoad(),
      });
    }, (problem) => (
      problem instanceof UnusableBackupError
        ? problem.message
        : 'Не удалось сравнить копию с расписанием. Проверь интернет и попробуй еще раз.'
    ));
    // Lets the same file be chosen again after it was corrected.
    event.target.value = '';
  }

  function restore(chosenCopy: ChosenCopy) {
    void run(async () => {
      const stored = await onLoad();
      if (!isEqual(chosenCopy.stored, stored)) {
        setCopy({ ...chosenCopy, stored });
        setError('Расписание успело измениться. Посмотри на новые числа и нажми еще раз.');
        return;
      }

      // The way back if the wrong file was chosen.
      saveCopy(stored);
      await onRestore(chosenCopy.contents);
      setCopy(null);
      setIsRestored(true);
    }, (problem) => {
      const reason = describeLessonSaveError(problem, '');
      // Without an answer from the database it is unknown whether the schedule was replaced.
      return reason
        ? `${reason} Данные не изменились.`
        : 'Не удалось восстановить расписание. Проверь интернет и выбери файл еще раз: сайт заново сравнит его с расписанием.';
    });
  }

  return (
    <div className="backup-restoring">
      <h3>Вернуть расписание из копии</h3>
      <p className="modal-text">
        Расписание станет таким, как в файле: чего в нём нет, то удалится. Текущие данные перед этим скачаются
        отдельным файлом.
      </p>
      <label className={`secondary-button ${isBusy ? 'is-disabled' : ''}`}>
        <Upload size={17} />
        Выбрать файл
        <input type="file" accept=".json,application/json" onChange={chooseFile} disabled={isBusy} />
      </label>
      {copy && (
        <>
          <div className="modal-text">
            <p>{copy.title}</p>
            {isAlreadyEqual ? <p>Расписание уже такое же</p> : (
              <>
                <p>Занятия: {describeChanges(copy.stored.lessons, copy.contents.lessons)}</p>
                <p>Адепты: {describeChanges(copy.stored.students, copy.contents.students)}</p>
              </>
            )}
          </div>
          {!isAlreadyEqual && (
            <div className="modal-actions">
              <button
                type="button"
                className="danger-button permanent-danger-button"
                onClick={() => restore(copy)}
                disabled={isBusy}
              >
                <History size={17} />
                {isBusy ? 'Восстанавливаю...' : 'Заменить расписание'}
              </button>
            </div>
          )}
        </>
      )}
      {error && <p className="auth-error" role="alert">{error}</p>}
      {isRestored && <p className="modal-text" role="status">Расписание восстановлено.</p>}
    </div>
  );
}

function describeChanges<Entry extends Lesson | Student>(stored: Entry[], copied: Entry[]) {
  const { added, changed, removed } = compareRecords(stored, copied);
  return `вернётся ${added}, изменится ${changed}, удалится ${removed}`;
}

function isEqual(first: ScheduleContents, second: ScheduleContents) {
  return [
    compareRecords(first.lessons, second.lessons),
    compareRecords(first.students, second.students),
  ].every(({ added, changed, removed }) => !added && !changed && !removed);
}

function saveCopy(contents: ScheduleContents) {
  const createdAt = new Date();
  downloadFile(getBackupFileName(createdAt), serializeBackup(contents, createdAt), 'application/json');
}
