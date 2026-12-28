import { ChevronLeft, ChevronRight, Download, LogOut, Palette, Share2, Users, Wallet } from 'lucide-react';
import { BrandName } from './BrandName';
import type { Theme } from './theme';
import { ThemeToggle } from './ThemeToggle';

export type ScheduleHeaderProps = {
  theme: Theme;
  isEditor: boolean;
  showPrices: boolean;
  onShare: () => void;
  onBackUp: () => void;
  onToggleTheme: () => void;
  onChooseTheme: () => void;
  onTogglePrices: () => void;
  onShowIncome: () => void;
  onManageStudents: () => void;
  onLogOut: () => void;
  onPreviousWeek: () => void;
  onCurrentWeek: () => void;
  onNextWeek: () => void;
};

export function ScheduleHeader({
  theme,
  isEditor,
  showPrices,
  onShare,
  onBackUp,
  onToggleTheme,
  onChooseTheme,
  onTogglePrices,
  onShowIncome,
  onManageStudents,
  onLogOut,
  onPreviousWeek,
  onCurrentWeek,
  onNextWeek,
}: ScheduleHeaderProps) {
  const pricesLabel = showPrices ? 'Скрыть цены' : 'Показать цены';

  return (
    <header className="topbar">
      <div className="hero-copy">
        <BrandName />
        <p className="hero-line">Контракты соблюдаются, уроки выполняются</p>
      </div>
      <div className="week-controls">
        {isEditor && (
          <>
            <button type="button" className="icon-button" onClick={onBackUp} title="Резервная копия">
              <Download size={18} />
            </button>
            <button type="button" className="icon-button" onClick={onShare} title="Поделиться расписанием">
              <Share2 size={18} />
            </button>
          </>
        )}
        <button type="button" className="icon-button" onClick={onChooseTheme} title="Выбрать тему">
          <Palette size={18} />
        </button>
        {isEditor && <ThemeToggle theme={theme} onToggle={onToggleTheme} />}
        <button
          type="button"
          className="price-toggle-button"
          onClick={onTogglePrices}
          title={pricesLabel}
          aria-label={pricesLabel}
          aria-pressed={showPrices}
        >
          <MoraIcon />
        </button>
        <button type="button" className="icon-button" onClick={onShowIncome} title="Доход и Excel">
          <Wallet size={18} />
        </button>
        <button type="button" className="icon-button" onClick={onManageStudents} title="Адепты">
          <Users size={18} />
        </button>
        <button type="button" className="icon-button" onClick={onLogOut} title="Выйти">
          <LogOut size={17} />
        </button>
        <div className="week-navigation" role="group" aria-label="Навигация по неделям">
          <button type="button" className="icon-button" onClick={onPreviousWeek} title="Предыдущая неделя">
            <ChevronLeft size={18} />
          </button>
          <button type="button" className="today-button" onClick={onCurrentWeek}>
            Сегодня
          </button>
          <button type="button" className="icon-button" onClick={onNextWeek} title="Следующая неделя">
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
    </header>
  );
}

function MoraIcon() {
  return (
    <svg
      className="mora-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="8" />
      <path d="M12 6.5 13.5 10.5 17.5 12 13.5 13.5 12 17.5 10.5 13.5 6.5 12 10.5 10.5Z" />
    </svg>
  );
}
