import { type FormEvent, useState } from 'react';
import { Trash2, UserPlus } from 'lucide-react';
import { ModalDialog, ModalHeader } from './ModalDialog';
import { formatCount, STUDENT_FORMS } from './russianPlural';
import {
  createEmptyStudent,
  formatStudentName,
  getNewStudentError,
  matchesName,
  normalizePrice,
  SUBJECT_LABELS,
  SUBJECTS,
} from './students';
import { SubjectSelect } from './SubjectSelect';
import type { DraftStudent, Student } from './types';

export type StudentManagerProps = {
  students: Student[];
  isEditor: boolean;
  isSaving: boolean;
  /** The last problem with the students; repeated here because the dialog covers the page. */
  statusMessage: string;
  /** Resolves to `false` when the student was not saved. */
  onAdd: (draft: DraftStudent) => Promise<boolean>;
  onChangePrice: (student: Student, price: number) => void;
  onDelete: (student: Student) => void;
  onClose: () => void;
};

export function StudentManager({
  students,
  isEditor,
  isSaving,
  statusMessage,
  onAdd,
  onChangePrice,
  onDelete,
  onClose,
}: StudentManagerProps) {
  const [query, setQuery] = useState('');

  return (
    <ModalDialog label="Управление адептами" onClose={onClose}>
      <section className="lesson-modal student-modal">
        <ModalHeader
          eyebrow={`${formatCount(students.length, STUDENT_FORMS)} в списке`}
          title="Адепты"
          onClose={onClose}
        />

        {isEditor && <NewStudentForm students={students} isSaving={isSaving} onAdd={onAdd} />}
        {statusMessage && <p className="auth-error" role="status">{statusMessage}</p>}

        <label>
          Найти адепта
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Имя или фамилия" />
        </label>

        <div className="student-lists">
          {SUBJECTS.map((subject) => {
            const subjectStudents = students.filter((student) => (
              student.subject === subject && matchesName(student, query)
            ));
            return (
              <section className="student-group" key={subject} aria-label={SUBJECT_LABELS[subject]}>
                <h3>{SUBJECT_LABELS[subject]}</h3>
                {subjectStudents.length ? (
                  <ul>
                    {subjectStudents.map((student) => (
                      <li key={student.id}>
                        <span>{formatStudentName(student)}</span>
                        <StudentPriceField
                          price={student.pricePerLesson}
                          isDisabled={!isEditor}
                          onChange={(price) => onChangePrice(student, price)}
                        />
                        {isEditor && (
                          <button
                            type="button"
                            className="icon-button small-icon-button"
                            onClick={() => onDelete(student)}
                            title="Удалить адепта"
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="empty-students">{query.trim() ? 'Никого не нашлось' : 'Пока никого'}</p>
                )}
              </section>
            );
          })}
        </div>
      </section>
    </ModalDialog>
  );
}

function NewStudentForm({ students, isSaving, onAdd }: Pick<StudentManagerProps, 'students' | 'isSaving' | 'onAdd'>) {
  const [draft, setDraft] = useState(createEmptyStudent);
  const [error, setError] = useState<string | null>(null);

  function updateDraft(changes: Partial<DraftStudent>) {
    setDraft((currentDraft) => ({ ...currentDraft, ...changes }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const problem = getNewStudentError(draft, students);
    setError(problem);
    if (problem) {
      return;
    }

    // The form is free for the next student at once. A failed one returns unless typing has begun.
    const emptyDraft = createEmptyStudent();
    setDraft(emptyDraft);
    if (!await onAdd(draft)) {
      setDraft((currentDraft) => (currentDraft === emptyDraft ? draft : currentDraft));
    }
  }

  return (
    <form className="student-form" onSubmit={submit}>
      <div className="student-form-grid">
        <label>
          Имя
          <input
            data-initial-focus
            value={draft.firstName}
            onChange={(event) => updateDraft({ firstName: event.target.value })}
            required
          />
        </label>
        <label>
          Фамилия
          <input value={draft.lastName} onChange={(event) => updateDraft({ lastName: event.target.value })} />
        </label>
        <label>
          Предмет
          <SubjectSelect value={draft.subject} onChange={(subject) => updateDraft({ subject })} />
        </label>
        <label>
          Цена
          <input
            type="number"
            min="0"
            step="25"
            value={draft.pricePerLesson}
            onChange={(event) => updateDraft({ pricePerLesson: normalizePrice(event.target.value) })}
          />
        </label>
      </div>
      <button type="submit" className="primary-button" disabled={isSaving}>
        <UserPlus size={17} />
        Добавить
      </button>
      {error && <p className="auth-error" role="alert">{error}</p>}
    </form>
  );
}

type StudentPriceFieldProps = {
  price: number;
  isDisabled: boolean;
  onChange: (price: number) => void;
};

/**
 * Reports a new price when the field loses focus, because every reported price is saved and
 * applied to the student's upcoming lessons. An emptied field returns to the saved price.
 */
function StudentPriceField({ price, isDisabled, onChange }: StudentPriceFieldProps) {
  const [typedPrice, setTypedPrice] = useState<string | null>(null);

  function commit() {
    setTypedPrice(null);
    if (typedPrice && normalizePrice(typedPrice) !== price) {
      onChange(normalizePrice(typedPrice));
    }
  }

  return (
    <label className="student-price-field">
      <span>Цена</span>
      <input
        type="number"
        min="0"
        step="25"
        value={typedPrice ?? price}
        disabled={isDisabled}
        onChange={(event) => setTypedPrice(event.target.value)}
        onBlur={commit}
      />
    </label>
  );
}
