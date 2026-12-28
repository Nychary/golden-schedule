import { type FormEvent, useState } from 'react';
import { CalendarSearch, Save, Trash2 } from 'lucide-react';
import { formatLongDate, isValidIsoDate } from './calendarDates';
import { composeTime, getHourPart, getMinutePart } from './clockTime';
import { getStudentBasePriceKopecks } from './lessonPriceSync';
import { getChangedFields, type LessonRepeatMode } from './lessons';
import { ModalDialog, ModalHeader } from './ModalDialog';
import { HOUR_ROWS } from './scheduleGrid';
import { SegmentedControl } from './SegmentedControl';
import { formatStudentName } from './students';
import { SubjectSelect } from './SubjectSelect';
import type { DraftLesson, LessonDurationMinutes, Student, Subject } from './types';

const HOUR_OPTIONS = HOUR_ROWS.map(getHourPart);
const MINUTE_OPTIONS = Array.from({ length: 12 }, (_, index) => String(index * 5).padStart(2, '0'));

const DURATION_OPTIONS: ReadonlyArray<{ value: LessonDurationMinutes; label: string }> = [
  { value: 60, label: '1 час' },
  { value: 90, label: '1,5 часа' },
];

const REPEAT_OPTIONS: ReadonlyArray<{ value: LessonRepeatMode; label: string }> = [
  { value: 'single', label: 'Разово' },
  { value: 'weekly', label: 'Постоянно' },
];

export type LessonEditorProps = {
  /** A draft with an id edits that lesson; without an id it creates a new one. */
  initialDraft: DraftLesson;
  students: Student[];
  isSaving: boolean;
  /** Returns why the draft cannot be saved, or `null` once saving has started. */
  onSave: (draft: DraftLesson, repeatMode: LessonRepeatMode, original: DraftLesson) => string | null;
  onDelete: (lessonId: string) => void;
  /** Returns `false` when the user declines the confirmation. */
  onDeleteSeries: (lessonId: string) => boolean;
  onManageStudents: () => void;
  /** Closes the form and lets the user pick a new time in the schedule itself. */
  onPickTime: (lessonId: string) => void;
  onClose: () => void;
};

export function LessonEditor({
  initialDraft,
  students,
  isSaving,
  onSave,
  onDelete,
  onDeleteSeries,
  onManageStudents,
  onPickTime,
  onClose,
}: LessonEditorProps) {
  const [draft, setDraft] = useState(initialDraft);
  const [repeatMode, setRepeatMode] = useState<LessonRepeatMode>('single');
  const [error, setError] = useState<string | null>(null);
  const { id: lessonId } = draft;
  const title = lessonId ? 'Редактировать урок' : 'Новый урок';
  const studentNames = getStudentNames(students, draft);
  const isEdited = Object.keys(getChangedFields(initialDraft, draft)).length > 0;

  function updateDraft(changes: Partial<DraftLesson>) {
    setDraft((currentDraft) => ({ ...currentDraft, ...changes }));
  }

  function selectStudent(student: string) {
    updateDraft({
      student,
      basePriceKopecks: getStudentBasePriceKopecks(students, draft.subject, student) ?? 0,
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const problem = onSave(draft, repeatMode, initialDraft);
    setError(problem);
    if (!problem) {
      onClose();
    }
  }

  return (
    <ModalDialog label={title} onClose={onClose}>
      <form className="lesson-modal" onSubmit={submit}>
        <ModalHeader
          eyebrow={isValidIsoDate(draft.date) ? formatLongDate(draft.date) : 'Дата не выбрана'}
          title={title}
          onClose={onClose}
        />

        <label>
          Предмет
          <SubjectSelect
            data-initial-focus
            value={draft.subject}
            onChange={(subject) => updateDraft({ subject, student: '', basePriceKopecks: 0 })}
          />
        </label>

        <label>
          Адепт
          <select value={draft.student} onChange={(event) => selectStudent(event.target.value)} required>
            <option value="" disabled>Выбери адепта</option>
            {studentNames.map((studentName) => (
              <option value={studentName} key={studentName}>{studentName}</option>
            ))}
          </select>
        </label>
        {!studentNames.length && (
          <button type="button" className="link-button" onClick={onManageStudents}>
            Добавить адепта
          </button>
        )}

        <SegmentedControl
          legend="Длительность"
          name="lesson-duration"
          options={DURATION_OPTIONS}
          value={draft.durationMinutes}
          onChange={(durationMinutes) => updateDraft({ durationMinutes })}
        />

        {!lessonId && (
          <SegmentedControl
            legend="Тип занятия"
            name="lesson-repeat"
            options={REPEAT_OPTIONS}
            value={repeatMode}
            onChange={setRepeatMode}
          />
        )}

        <div className="modal-row">
          <label>
            Дата
            <input
              type="date"
              value={draft.date}
              onChange={(event) => updateDraft({ date: event.target.value })}
              required
            />
          </label>
          <TimeFields time={draft.time} onChange={(time) => updateDraft({ time })} />
        </div>
        {lessonId && (
          <button
            type="button"
            className="secondary-button"
            onClick={() => onPickTime(lessonId)}
            disabled={isSaving || isEdited}
            title={isEdited ? 'Сначала сохрани изменения' : 'Закрыть окно и нажать на свободное время'}
          >
            <CalendarSearch size={17} />
            Выбрать время в расписании
          </button>
        )}

        <label>
          Тема урока
          <input value={draft.topic} onChange={(event) => updateDraft({ topic: event.target.value })} />
        </label>
        <label>
          Домашнее задание
          <textarea value={draft.homework} onChange={(event) => updateDraft({ homework: event.target.value })} rows={2} />
        </label>
        <div className="mark-fields">
          <label>
            <input type="checkbox" checked={draft.isHeld} onChange={(event) => updateDraft({ isHeld: event.target.checked })} />
            Проведён
          </label>
          <label>
            <input type="checkbox" checked={draft.isPaid} onChange={(event) => updateDraft({ isPaid: event.target.checked })} />
            Оплачен
          </label>
        </div>

        <label>
          Заметка
          <textarea
            value={draft.note}
            onChange={(event) => updateDraft({ note: event.target.value })}
            placeholder="Что пройти, что подготовить"
            rows={3}
          />
        </label>

        {error && <p className="auth-error lesson-editor-error" role="alert">{error}</p>}

        <footer>
          {lessonId && (
            <div className="danger-actions">
              <button
                type="button"
                className="danger-button"
                onClick={() => {
                  onDelete(lessonId);
                  onClose();
                }}
                disabled={isSaving}
                title="Удалить только этот урок"
              >
                <Trash2 size={17} />
                Удалить
              </button>
              <button
                type="button"
                className="danger-button permanent-danger-button"
                onClick={() => {
                  if (onDeleteSeries(lessonId)) {
                    onClose();
                  }
                }}
                disabled={isSaving}
                title="Удалить этот урок и все будущие такие же занятия"
              >
                <Trash2 size={17} />
                Удалить навсегда
              </button>
            </div>
          )}
          <button type="submit" className="primary-button" disabled={isSaving}>
            <Save size={17} />
            Сохранить
          </button>
        </footer>
      </form>
    </ModalDialog>
  );
}

function TimeFields({ time, onChange }: { time: string; onChange: (time: string) => void }) {
  const hour = getHourPart(time);
  const minutes = getMinutePart(time);
  // A stored lesson may start at a minute that is not in the list, and editing must not change it.
  const minuteOptions = MINUTE_OPTIONS.includes(minutes) ? MINUTE_OPTIONS : [...MINUTE_OPTIONS, minutes].sort();

  return (
    <fieldset className="time-fieldset">
      <legend>Начало</legend>
      <div className="time-parts">
        <label>
          Часы
          <select value={hour} onChange={(event) => onChange(composeTime(event.target.value, minutes))}>
            {HOUR_OPTIONS.map((option) => <option value={option} key={option}>{option}</option>)}
          </select>
        </label>
        <label>
          Минуты
          <select value={minutes} onChange={(event) => onChange(composeTime(hour, event.target.value))}>
            {minuteOptions.map((option) => <option value={option} key={option}>{option}</option>)}
          </select>
        </label>
      </div>
    </fieldset>
  );
}

/** Keeps the current student in the list even if they have been removed since the lesson was saved. */
function getStudentNames(students: Student[], { subject, student }: { subject: Subject; student: string }) {
  const names = students.filter((candidate) => candidate.subject === subject).map(formatStudentName);
  return student && !names.includes(student) ? [student, ...names] : names;
}
