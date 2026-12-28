import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Copy, RefreshCw } from 'lucide-react';
import { ModalDialog, ModalHeader } from './ModalDialog';
import {
  buildPublicScheduleUrl,
  getOrCreatePublicScheduleToken,
  rotatePublicScheduleToken,
} from './scheduleShareStorage';

const DIALOG_TITLE = 'Поделиться расписанием';
const ROTATE_CONFIRMATION = 'Старая ссылка сразу перестанет работать. Обновить ссылку?';

export type ShareScheduleDialogProps = {
  onClose: () => void;
};

/**
 * Shows the public link and lets an editor copy or replace it. The dialog cannot be closed while a
 * link is being copied or replaced, otherwise the outcome would be lost.
 */
export function ShareScheduleDialog({ onClose }: ShareScheduleDialogProps) {
  const [link, setLink] = useState('');
  const [status, setStatus] = useState('');
  const [operation, setOperation] = useState<'loading' | 'copying' | 'rotating' | null>('loading');
  const isMounted = useRef(false);
  const isBusy = operation !== null;
  const isCloseBlocked = isBusy && operation !== 'loading';

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  useEffect(() => {
    let isCurrent = true;

    async function loadLink() {
      let problem = '';
      try {
        const token = await getOrCreatePublicScheduleToken();
        if (isCurrent) {
          setLink(buildPublicScheduleUrl(token));
        }
      } catch (error) {
        problem = getErrorText(error);
      }
      if (isCurrent) {
        setStatus(problem);
        setOperation(null);
      }
    }

    void loadLink();
    return () => {
      isCurrent = false;
    };
  }, []);

  async function copyLink() {
    setOperation('copying');
    setStatus('');
    setStatus(await copyToClipboard(link));
    setOperation(null);
  }

  async function rotateLink() {
    if (!window.confirm(ROTATE_CONFIRMATION)) {
      return;
    }

    setOperation('rotating');
    setStatus('');
    try {
      const nextLink = buildPublicScheduleUrl(await rotatePublicScheduleToken());
      // Losing editing rights removes the dialog; the clipboard must stay untouched then.
      if (!isMounted.current) {
        return;
      }
      // The new link has to be on screen first, so it can be copied by hand if the clipboard refuses.
      flushSync(() => setLink(nextLink));
      setStatus(await copyToClipboard(nextLink));
    } catch (error) {
      setStatus(getErrorText(error));
    }
    setOperation(null);
  }

  return (
    <ModalDialog label={DIALOG_TITLE} onClose={onClose} isCloseBlocked={isCloseBlocked}>
      <section className="lesson-modal share-schedule-modal">
        <ModalHeader
          eyebrow="Публичный доступ"
          title={DIALOG_TITLE}
          onClose={onClose}
          isCloseBlocked={isCloseBlocked}
        />

        <label className="share-schedule-field">
          Ссылка на расписание
          <input
            data-initial-focus
            className="share-schedule-link"
            value={link}
            readOnly
            onFocus={(event) => event.currentTarget.select()}
            aria-busy={isBusy}
          />
        </label>

        <div className="modal-actions">
          <button type="button" className="primary-button" disabled={isBusy || !link} onClick={() => void copyLink()}>
            <Copy size={17} />
            Копировать ссылку
          </button>
          <button type="button" className="danger-button" disabled={isBusy || !link} onClick={() => void rotateLink()}>
            <RefreshCw size={17} />
            Обновить ссылку
          </button>
        </div>

        {status && <p className="modal-text" role="status">{status}</p>}
      </section>
    </ModalDialog>
  );
}

/** Returns the text that tells the user how it went; browsers may deny access to the clipboard. */
async function copyToClipboard(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return 'Ссылка скопирована';
  } catch {
    return 'Скопируйте ссылку вручную';
  }
}

function getErrorText(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}
