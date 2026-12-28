import { useEffect, useMemo, useState } from 'react';
import { addWeeks, getTodayIso, getWeekDays, startOfWeek } from './calendarDates';
import { BackupDialog } from './BackupDialog';
import { CHARACTER_ARTWORK } from './characterArtwork';
import { LessonEditor } from './LessonEditor';
import { createEmptyLesson } from './lessons';
import { LoginScreen, SessionCheckScreen } from './LoginScreen';
import { ScheduleHeader } from './ScheduleHeader';
import { ShareScheduleDialog } from './ShareScheduleDialog';
import { StudentManager } from './StudentManager';
import { applyTheme, getNextTheme, persistTheme, readStoredTheme, type Theme } from './theme';
import type { DraftLesson } from './types';
import { useAuth } from './useAuth';
import { useScheduleData, type ScheduleData } from './useScheduleData';
import { WeekCalendar } from './WeekCalendar';
import { WeekSummary } from './WeekSummary';
import { WorkspaceFrame } from './WorkspaceFrame';

/** The private application: decides between the login screen and the schedule of the signed-in user. */
export function App() {
  const [theme, setTheme] = useState<Theme>(() => readStoredTheme());
  const schedule = useScheduleData();
  const { isAuthLoading, logIn, logOut } = useAuth(schedule.startSession);
  const toggleTheme = () => setTheme(getNextTheme);

  useEffect(() => {
    applyTheme(theme);
    persistTheme(theme);
  }, [theme]);

  if (isAuthLoading) {
    return <SessionCheckScreen />;
  }

  if (!schedule.sessionUserId) {
    return <LoginScreen theme={theme} onToggleTheme={toggleTheme} onLogIn={logIn} />;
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
      onToggleTheme={toggleTheme}
      onLogOut={() => void leaveSchedule()}
    />
  );
}

type ScheduleWorkspaceProps = {
  schedule: ScheduleData;
  theme: Theme;
  onToggleTheme: () => void;
  onLogOut: () => void;
};

function ScheduleWorkspace({ schedule, theme, onToggleTheme, onLogOut }: ScheduleWorkspaceProps) {
  const [weekStart, setWeekStart] = useState(() => startOfWeek(getTodayIso()));
  const [showPrices, setShowPrices] = useState(false);
  const [draft, setDraft] = useState<DraftLesson | null>(null);
  const [isStudentManagerOpen, setIsStudentManagerOpen] = useState(false);
  const [isShareDialogOpen, setIsShareDialogOpen] = useState(false);
  const [isBackupDialogOpen, setIsBackupDialogOpen] = useState(false);
  const weekDays = useMemo(() => getWeekDays(weekStart), [weekStart]);
  const { isEditor, isLoading, isSaving, lessons, statusMessage, students } = schedule;
  const character = CHARACTER_ARTWORK[theme];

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
              onToggleTheme={onToggleTheme}
              onTogglePrices={() => setShowPrices((isShown) => !isShown)}
              onManageStudents={() => setIsStudentManagerOpen(true)}
              onLogOut={onLogOut}
              onPreviousWeek={() => setWeekStart(addWeeks(weekStart, -1))}
              onCurrentWeek={() => setWeekStart(startOfWeek(getTodayIso()))}
              onNextWeek={() => setWeekStart(addWeeks(weekStart, 1))}
            />
            <WeekSummary
              weekDays={weekDays}
              lessons={lessons}
              showPrices={showPrices}
              onRefresh={() => void schedule.refreshAll()}
            />
            {statusMessage && <p className="status-message" role="status">{statusMessage}</p>}
            <WeekCalendar
              weekDays={weekDays}
              lessons={lessons}
              isEditor={isEditor}
              isLoading={isLoading}
              isSaving={isSaving}
              showPrices={showPrices}
              onCreateLesson={(date, time) => setDraft(createEmptyLesson(date, time))}
              onEditLesson={setDraft}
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
          onClose={() => setDraft(null)}
        />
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
      {isEditor && isShareDialogOpen && (
        <ShareScheduleDialog onClose={() => setIsShareDialogOpen(false)} />
      )}
      {isEditor && isBackupDialogOpen && (
        <BackupDialog onLoad={schedule.loadStoredSchedule} onClose={() => setIsBackupDialogOpen(false)} />
      )}
    </WorkspaceFrame>
  );
}
