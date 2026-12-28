import { ModalDialog, ModalHeader } from './ModalDialog';
import { SegmentedControl } from './SegmentedControl';
import { isDarkTheme, THEMES, type Theme } from './theme';

const DIALOG_TITLE = 'Тема оформления';

export type ThemeDialogProps = {
  theme: Theme;
  hasNightThemes: boolean;
  onChange: (theme: Theme) => void;
  onClose: () => void;
};

/** The chosen theme is applied at once, so the page behind the dialog shows what it looks like. */
export function ThemeDialog({ theme, hasNightThemes, onChange, onClose }: ThemeDialogProps) {
  const themes = THEMES.filter(({ value }) => hasNightThemes || !isDarkTheme(value));

  return (
    <ModalDialog label={DIALOG_TITLE} onClose={onClose}>
      <section className="lesson-modal">
        <ModalHeader eyebrow="Внешний вид" title={DIALOG_TITLE} onClose={onClose} />
        <SegmentedControl legend="Тема" name="theme" options={themes} value={theme} onChange={onChange} />
        <p className="modal-text">Выбор сохраняется в этом браузере. На странице по ссылке тема не меняется.</p>
      </section>
    </ModalDialog>
  );
}
