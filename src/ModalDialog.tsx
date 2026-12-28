import { type PropsWithChildren, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

const FOCUSABLE_ELEMENTS = [
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'button:not([disabled])',
  '[href]',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export type ModalDialogProps = PropsWithChildren<{
  /** The name screen readers announce. */
  label: string;
  onClose: () => void;
  /** Keeps the dialog open while an operation that must not be abandoned is running. */
  isCloseBlocked?: boolean;
}>;

/**
 * The frame of every modal window: dims the page, keeps the keyboard focus inside and returns it to
 * the opener afterwards. Escape and a press outside the content close it. When it opens, the focus
 * goes to the element marked with `data-initial-focus`, or to the first one that can take it.
 */
export function ModalDialog({ label, onClose, isCloseBlocked = false, children }: ModalDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);

  function requestClose() {
    if (isCloseBlocked) {
      return;
    }
    // Fields that save on blur would lose their value if they were removed while focused.
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    onClose();
  }

  useEffect(() => {
    const opener = document.activeElement;
    const dialog = dialogRef.current;
    const initialElement = dialog?.querySelector<HTMLElement>('[data-initial-focus]')
      ?? dialog?.querySelector<HTMLElement>(FOCUSABLE_ELEMENTS);
    initialElement?.focus();

    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) {
        opener.focus({ preventScroll: true });
      }
    };
  }, []);

  // Subscribes again after every render, so the handler always sees the current props.
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const dialog = dialogRef.current;
      if (!dialog || !isTopmostDialog(dialog)) {
        return;
      }

      if (event.key === 'Escape') {
        event.preventDefault();
        requestClose();
      } else if (event.key === 'Tab') {
        keepFocusInside(dialog, event);
      }
    }

    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  });

  return createPortal(
    <div
      ref={dialogRef}
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          // The press itself would move the focus to the page after it has returned to the opener.
          event.preventDefault();
          requestClose();
        }
      }}
    >
      {children}
    </div>,
    document.body,
  );
}

export type ModalHeaderProps = {
  eyebrow: string;
  title: string;
  onClose: () => void;
  isCloseBlocked?: boolean;
};

export function ModalHeader({ eyebrow, title, onClose, isCloseBlocked = false }: ModalHeaderProps) {
  return (
    <header>
      <div>
        <p>{eyebrow}</p>
        <h2>{title}</h2>
      </div>
      <button type="button" className="icon-button" onClick={onClose} disabled={isCloseBlocked} title="Закрыть">
        <X size={18} />
      </button>
    </header>
  );
}

/** The student list can open on top of the lesson editor; the keyboard belongs to the upper one. */
function isTopmostDialog(dialog: HTMLElement) {
  const openDialogs = document.querySelectorAll('.modal-backdrop');
  return openDialogs[openDialogs.length - 1] === dialog;
}

function keepFocusInside(dialog: HTMLElement, event: KeyboardEvent) {
  const focusableElements = dialog.querySelectorAll<HTMLElement>(FOCUSABLE_ELEMENTS);
  if (!focusableElements.length) {
    event.preventDefault();
    return;
  }

  const firstElement = focusableElements[0];
  const lastElement = focusableElements[focusableElements.length - 1];
  const edgeElement = event.shiftKey ? firstElement : lastElement;
  if (document.activeElement === edgeElement || !dialog.contains(document.activeElement)) {
    event.preventDefault();
    (event.shiftKey ? lastElement : firstElement).focus();
  }
}
