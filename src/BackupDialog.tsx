import { useState } from 'react';
import { Download } from 'lucide-react';
import { ModalDialog, ModalHeader } from './ModalDialog';
import { formatCount, LESSON_FORMS, STUDENT_FORMS } from './russianPlural';
import { downloadTextFile, getBackupFileName, serializeBackup } from './scheduleBackup';
import type { LoadedSchedule } from './useScheduleData';

const DIALOG_TITLE = 'Резервная копия';

export type BackupDialogProps = {
  /** Reads the stored data anew: the page may show an outdated or partly loaded schedule. */
  onLoad: () => Promise<LoadedSchedule>;
  onClose: () => void;
};

export function BackupDialog({ onLoad, onClose }: BackupDialogProps) {
  const [status, setStatus] = useState('');
  const [isPreparing, setIsPreparing] = useState(false);

  async function downloadBackup() {
    setIsPreparing(true);
    setStatus('');
    try {
      const contents = await onLoad();
      const createdAt = new Date();
      downloadTextFile(getBackupFileName(createdAt), serializeBackup(contents, createdAt), 'application/json');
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
    <ModalDialog label={DIALOG_TITLE} onClose={onClose}>
      <section className="lesson-modal backup-modal">
        <ModalHeader eyebrow="Сохранение данных" title={DIALOG_TITLE} onClose={onClose} />
        <p className="modal-text">
          Файл содержит все занятия, адептов, цены и заметки. Храни его там, где его не увидят посторонние.
        </p>
        <div className="modal-actions">
          <button
            type="button"
            className="primary-button"
            data-initial-focus
            disabled={isPreparing}
            onClick={() => void downloadBackup()}
          >
            <Download size={17} />
            {isPreparing ? 'Готовлю копию...' : 'Скачать копию'}
          </button>
        </div>
        {status && <p className="modal-text" role="status">{status}</p>}
      </section>
    </ModalDialog>
  );
}
