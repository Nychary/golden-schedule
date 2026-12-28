import { useEffect, useMemo, useState } from 'react';
import { addWeeks, getTodayIso, getWeekDays, startOfWeek } from './calendarDates';
import { BackupDialog } from './BackupDialog';
import { CHARACTER_ARTWORK } from './characterArtwork';
import { IncomeDialog } from './IncomeDialog';
import { LessonEditor } from './LessonEditor';
import { createEmptyLesson } from './lessons';
import { LoginScreen, SessionCheckScreen } from './LoginScreen';
import { MoveBanner } from './MoveBanner';
import { ScheduleHeader } from './ScheduleHeader';
import { persistView, readStoredView, SCHEDULE_VIEWS } from './scheduleView';
import { ScheduleViews } from './ScheduleViews';
import { SegmentedControl } from './SegmentedControl';
import { ShareScheduleDialog } from './ShareScheduleDialog';
import { StudentManager } from './StudentManager';
import { applyTheme, DEFAULT_THEME, getDayTheme, getNextTheme, persistTheme, readStoredTheme, type Theme } from './theme';
import { ThemeDialog } from './ThemeDialog';
import type { DraftLesson, Lesson } from './types';
import { useAuth } from './useAuth';
import { useScheduleData, type ScheduleData } from './useScheduleData';
import { WeekSummary } from './WeekSummary';
import { WorkspaceFrame } from './WorkspaceFrame';

/** The private application: decides between the login screen and the schedule of the signed-in user. */
export function App() {
  const [chosenTheme, setChosenTheme] = useState<Theme>(() => readStoredTheme());
  const schedule = useScheduleData();
  // A night theme waits until the server confirms the role, so nobody but the tutor sees it even for a moment.
  const theme = schedule.isEditor ? chosenTheme : getDayTheme(chosenTheme);
  const { isAuthLoading, logIn, logOut } = useAuth(schedule.startSession);

  useEffect(() => {
    applyTheme(theme);
    // The public page can open in the same tab, and it is always light.
    return () => applyTheme(DEFAULT_THEME);
  }, [theme]);

  useEffect(() => {
    persistTheme(chosenTheme);
  }, [chosenTheme]);

  if (isAuthLoading) {
    return <SessionCheckScreen />;
  }

  if (!schedule.sessionUserId) {
    return <LoginScreen theme={theme} onLogIn={logIn} />;
  }

  async function leaveSchedule() {
    const problem = await logOut();
    if (problem) {
      schedule.showStatus(problem);
    }
  }

  // The key closes every dialog and drops every draft when another user signs in.
  return (
    <ScheduleWorkspace
      key={schedule.sessionUserId}
      schedule={schedule}
      theme={theme}
      onChangeTheme={setChosenTheme}
      onLogOut={() => void leaveSchedule()}
    />
  );
}

type ScheduleWorkspaceProps = {
  schedule: ScheduleData;
  theme: Theme;
  onChangeTheme: (theme: Theme) => void;
  onLogOut: () => void;
};

function ScheduleWorkspace({ schedule, theme, onChangeTheme, onLogOut }: ScheduleWorkspaceProps) {
  const [view, setView] = useState(() => readStoredView());
  /** The day of the one-day view; the other views show its whole week. */
  const [selectedDay, setSelectedDay] = useState(getTodayIso);
  const [showPrices, setShowPrices] = useState(false);
  const [draft, setDraft] = useState<DraftLesson | null>(null);
  const [movingLessonId, setMovingLessonId] = useState<string | null>(null);
  const [isStudentManagerOpen, setIsStudentManagerOpen] = useState(false);
  const [isIncomeOpen, setIsIncomeOpen] = useState(false);
  const [isShareDialogOpen, setIsShareDialogOpen] = useState(false);
  const [isBackupDialogOpen, setIsBackupDialogOpen] = useState(false);
  const [isThemeDialogOpen, setIsThemeDialogOpen] = useState(false);
  const weekDays = useMemo(() => getWeekDays(startOfWeek(selectedDay)), [selectedDay]);
  const { isEditor, isSaving, lessons, statusMessage, students } = schedule;
  const movingLesson = isEditor ? lessons.find(({ id }) => id === movingLessonId) : undefined;
  const isBusy = schedule.isLoading || isSaving;
  const character = CHARACTER_ARTWORK[theme];

  useEffect(() => persistView(view), [view]);

  function chooseTime(date: string, time: string) {
    if (!movingLesson) {
      setDraft(createEmptyLesson(date, time));
    } else if (schedule.moveLesson(movingLesson, date, time)) {
      setMovingLessonId(null);
    }
  }

  function chooseLesson(lesson: Lesson) {
    if (movingLesson) {
      // Its time is taken, and moving there explains that.
      chooseTime(lesson.date, lesson.time);
    } else {
      setDraft(lesson);
    }
  }

  return (
    <WorkspaceFrame
      characterSrc={character.src}
      characterAlt={character.alt}
      characterVisibleLeftRatio={character.visibleLeftRatio}
      characterScheduleOverlap={character.scheduleOverlap}
    >
      <main className="app-shell">
        <div className="layout-shell">
          <div className="schedule-panel">
            <ScheduleHeader
              theme={theme}
              isEditor={isEditor}
              showPrices={showPrices}
              onShare={() => setIsShareDialogOpen(true)}
              onBackUp={() => setIsBackupDialogOpen(true)}
              onChooseTheme={() => setIsThemeDialogOpen(true)}
              onToggleTheme={() => onChangeTheme(getNextTheme(theme))}
              onTogglePrices={() => setShowPrices((isShown) => !isShown)}
              onShowIncome={() => setIsIncomeOpen(true)}
              onManageStudents={() => setIsStudentManagerOpen(true)}
              onLogOut={onLogOut}
              onPreviousWeek={() => setSelectedDay(addWeeks(selectedDay, -1))}
              onCurrentWeek={() => setSelectedDay(getTodayIso())}
              onNextWeek={() => setSelectedDay(addWeeks(selectedDay, 1))}
            />
            <WeekSummary
              weekDays={weekDays}
              lessons={lessons}
              showPrices={showPrices}
              onRefresh={() => void schedule.refreshAll()}
            >
              <SegmentedControl legend="Вид расписания" name="view" options={SCHEDULE_VIEWS} value={view} onChange={setView} />
            </WeekSummary>
            {statusMessage && !movingLesson && <p className="status-message" role="status">{statusMessage}</p>}
            {movingLesson && <MoveBanner lesson={movingLesson} problem={statusMessage} onCancel={() => setMovingLessonId(null)} />}
            <ScheduleViews
              view={view}
              weekDays={weekDays}
              selectedDay={selectedDay}
              lessons={lessons}
              isEditor={isEditor}
              isLoading={schedule.isLoading}
              areLessonsLoaded={schedule.areLessonsLoaded}
              isBusy={isBusy}
              showPrices={showPrices}
              onSelectDay={setSelectedDay}
              movingLesson={movingLesson}
              onChooseTime={chooseTime}
              onChooseLesson={chooseLesson}
              onMarkLessons={schedule.markLessons}
              onMoveLesson={schedule.moveLesson}
            />
          </div>
          <div className="character-slot" aria-hidden="true" />
        </div>
      </main>

      {isEditor && draft && (
        <LessonEditor
          initialDraft={draft}
          students={students}
          isSaving={isSaving}
          onSave={schedule.saveLessonDraft}
          onDelete={schedule.deleteLesson}
          onDeleteSeries={schedule.deleteLessonSeries}
          onManageStudents={() => setIsStudentManagerOpen(true)}
          onPickTime={(lessonId) => {
            // An earlier message would look like the reason why the first chosen time does not suit.
            schedule.showStatus('');
            setMovingLessonId(lessonId);
            setDraft(null);
          }}
          onClose={() => setDraft(null)}
        />
      )}
      {isThemeDialogOpen && (
        <ThemeDialog theme={theme} hasNightThemes={isEditor} onChange={onChangeTheme} onClose={() => setIsThemeDialogOpen(false)} />
      )}
      {isStudentManagerOpen && (
        <StudentManager
          students={students}
          isEditor={isEditor}
          isSaving={isSaving}
          statusMessage={schedule.studentStatusMessage}
          onAdd={schedule.addStudent}
          onChangePrice={schedule.updateStudentPrice}
          onDelete={schedule.deleteStudent}
          onClose={() => setIsStudentManagerOpen(false)}
        />
      )}
      {isIncomeOpen && (
        <IncomeDialog
          lessons={lessons}
          statusMessage={statusMessage}
          isEditor={isEditor}
          isBusy={isBusy}
          onMarkLessons={schedule.markLessons}
          onClose={() => setIsIncomeOpen(false)}
        />
      )}
      {isEditor && isShareDialogOpen && (
        <ShareScheduleDialog onClose={() => setIsShareDialogOpen(false)} />
      )}
      {isEditor && isBackupDialogOpen && (
        <BackupDialog
          onLoad={schedule.loadStoredSchedule}
          onRestore={schedule.replaceStoredSchedule}
          onClose={() => setIsBackupDialogOpen(false)}
        />
      )}
    </WorkspaceFrame>
  );
}
