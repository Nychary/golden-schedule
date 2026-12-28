import { useCallback, useEffect, useRef, useState } from 'react';
import { canEdit, loadCurrentAccessLevel, type AccessLevel } from './accessControl';
import { formatNumericDate } from './calendarDates';
import { collectFutureLessonPriceUpdates, synchronizeUpcomingLessonPrice } from './lessonPriceSync';
import {
  describeLessonSaveError,
  findLessonConflicts,
  getLessonDraftError,
  isLessonWithinSchedule,
  LESSON_CONFLICT_MESSAGE,
  LESSON_OUT_OF_BOUNDS_MESSAGE,
} from './lessonRules';
import {
  createLessonsFromDraft,
  findWeeklySeriesFrom,
  getChangedFields,
  mergeLessonUpdates,
  sortLessons,
  trimDraft,
  type LessonRepeatMode,
} from './lessons';
import { createOperationQueue, type OperationQueue } from './operationQueue';
import {
  createLessons,
  createStudent,
  loadLessons,
  loadStudents,
  MissingRecordError,
  PartlySavedError,
  removeLesson,
  removeLessons,
  removeStudent,
  restoreSchedule,
  saveStudentPrice,
  scheduleStorageMode,
  updateLessons,
} from './scheduleStorage';
import { normalizePrice, sortStudents } from './students';
import type { ScheduleContents } from './scheduleBackup';
import type { DraftLesson, DraftStudent, Lesson, LessonChanges, LessonMarks, Student } from './types';

/** The student dialog covers the page, so it repeats the messages about students. */
type StatusTopic = 'schedule' | 'students';

type Mutation = {
  queue: OperationQueue;
  /** Writes the change. Access can be lost during any await, so check `isAuthorized` before going on. */
  persist: (isAuthorized: () => boolean) => Promise<void>;
  /** Undoes the change that is already on screen. */
  rollback: () => void;
  describeError: (error: unknown) => string;
  /** Disables the calendar and the forms until the write finishes. */
  isBlocking: boolean;
};

/**
 * Owns the lessons and students of the signed-in user: loading, optimistic changes and rollback.
 *
 * Changes appear at once and are written through queues in the order they were made. Counters in refs
 * mark which answers are still wanted: a load that was overtaken by a change, a newer load or another
 * session is ignored when it finally arrives.
 */
export function useScheduleData() {
  const [sessionUserId, setSessionUserId] = useState<string | null>(null);
  const [accessLevel, setAccessLevel] = useState<AccessLevel>('readonly');
  const [lessons, setLessons] = useState<Lesson[]>([]);
  /** Tells an empty schedule from one that has not arrived; a later failure keeps the lessons on screen. */
  const [areLessonsLoaded, setAreLessonsLoaded] = useState(false);
  const [students, setStudents] = useState<Student[]>([]);
  const [loadedSchedule, setLoadedSchedule] = useState<ScheduleContents | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [status, setStatus] = useState<{ text: string; topic: StatusTopic }>({ text: '', topic: 'schedule' });
  const [lessonQueue] = useState(createOperationQueue);
  const [studentQueue] = useState(createOperationQueue);

  const activeSessionUserId = useRef<string | null>(null);
  const activeAccessLevel = useRef<AccessLevel>('readonly');
  /** Students as stored, without optimistic changes. Prices of new lessons are taken only from here. */
  const persistedStudents = useRef<Student[]>([]);
  const authorizationGeneration = useRef(0);
  const refreshGeneration = useRef(0);
  const mutationGeneration = useRef(0);
  const lessonLoadGeneration = useRef(0);
  const fullRefreshGeneration = useRef(0);

  const isEditor = canEdit(accessLevel);

  const showStatus = useCallback((text: string, topic: StatusTopic = 'schedule') => setStatus({ text, topic }), []);

  const beginRefresh = useCallback(() => {
    refreshGeneration.current += 1;
    return refreshGeneration.current;
  }, []);

  const beginMutation = useCallback(() => {
    mutationGeneration.current += 1;
    beginRefresh();
  }, [beginRefresh]);

  const updateAccessLevel = useCallback((nextAccessLevel: AccessLevel) => {
    if (canEdit(activeAccessLevel.current) && !canEdit(nextAccessLevel)) {
      authorizationGeneration.current += 1;
      beginMutation();
      setLoadedSchedule(null);
    }
    activeAccessLevel.current = nextAccessLevel;
    setAccessLevel(nextAccessLevel);
  }, [beginMutation]);

  /** Returns a check that turns false for good once the session changes or editing rights are lost. */
  const captureAuthorization = useCallback(() => {
    const generation = authorizationGeneration.current;
    const userId = activeSessionUserId.current;
    return () => generation === authorizationGeneration.current
      && userId === activeSessionUserId.current
      && canEdit(activeAccessLevel.current);
  }, []);

  /** Switches to another user, or to nobody. Data of the previous user disappears immediately. */
  const startSession = useCallback((userId: string | null) => {
    if (activeSessionUserId.current === userId) {
      return;
    }

    activeSessionUserId.current = userId;
    authorizationGeneration.current += 1;
    lessonLoadGeneration.current += 1;
    beginMutation();
    activeAccessLevel.current = 'readonly';
    persistedStudents.current = [];
    setSessionUserId(userId);
    setAccessLevel('readonly');
    setLessons([]);
    setAreLessonsLoaded(false);
    setStudents([]);
    setLoadedSchedule(null);
    setIsLoading(false);
    setIsSaving(false);
    showStatus('');
  }, [beginMutation, showStatus]);

  /** A background load leaves the calendar usable; a change made meanwhile simply wins over it. */
  const loadLessonsForGeneration = useCallback(async (generation: number, isBackground: boolean) => {
    const loadGeneration = lessonLoadGeneration.current + 1;
    lessonLoadGeneration.current = loadGeneration;
    if (!isBackground) {
      setIsLoading(true);
    }

    try {
      const loadedLessons = sortLessons(await loadLessons());
      if (generation === refreshGeneration.current) {
        setLessons(loadedLessons);
        setAreLessonsLoaded(true);
      }
      return loadedLessons;
    } catch {
      if (generation === refreshGeneration.current) {
        showStatus('Не удалось загрузить расписание. Проверь Supabase-настройки.');
      }
      return null;
    } finally {
      if (loadGeneration === lessonLoadGeneration.current) {
        setIsLoading(false);
      }
    }
  }, [showStatus]);

  const loadStudentsForGeneration = useCallback(async (generation: number) => {
    try {
      const loadedStudents = sortStudents(await loadStudents());
      if (generation === refreshGeneration.current) {
        persistedStudents.current = loadedStudents;
        setStudents(loadedStudents);
      }
      return loadedStudents;
    } catch {
      if (generation === refreshGeneration.current) {
        showStatus('Не удалось загрузить список адептов. Обнови данные, чтобы повторить попытку.', 'students');
      }
      return null;
    }
  }, [showStatus]);

  /** Reloads everything after pending writes are finished, so the server answer already includes them. */
  const refreshAll = useCallback(async ({ isBackground = false } = {}) => {
    const userId = activeSessionUserId.current;
    const fullRefresh = fullRefreshGeneration.current + 1;
    fullRefreshGeneration.current = fullRefresh;
    let isOvertaken: boolean;
    // Not repeated below: a change that overtakes this refresh may have failed and said why.
    showStatus('');

    do {
      await Promise.all([lessonQueue.drain(), studentQueue.drain()]);
      if (userId !== activeSessionUserId.current) {
        return;
      }

      const generation = beginRefresh();
      const [loadedLessons, loadedStudents] = await Promise.all([
        loadLessonsForGeneration(generation, isBackground),
        loadStudentsForGeneration(generation),
      ]);

      if (generation === refreshGeneration.current && loadedLessons && loadedStudents) {
        setLoadedSchedule({ lessons: loadedLessons, students: loadedStudents });
      }

      // A change made meanwhile discards what was loaded here, and only a newer full refresh would replace it.
      isOvertaken = generation !== refreshGeneration.current && fullRefresh === fullRefreshGeneration.current;
    } while (isOvertaken);
  }, [beginRefresh, lessonQueue, loadLessonsForGeneration, loadStudentsForGeneration, showStatus, studentQueue]);

  useEffect(() => {
    if (!sessionUserId) {
      return;
    }

    let isCurrent = true;
    loadCurrentAccessLevel()
      // Without a confirmed role the schedule stays read-only.
      .catch((): AccessLevel => 'readonly')
      .then((loadedAccessLevel) => {
        if (isCurrent) {
          updateAccessLevel(loadedAccessLevel);
        }
      })
      .catch(() => undefined);

    return () => {
      isCurrent = false;
    };
  }, [sessionUserId, updateAccessLevel]);

  useEffect(() => {
    if (!sessionUserId) {
      return;
    }

    void refreshAll();
    if (scheduleStorageMode !== 'online') {
      return;
    }

    const refreshOnFocus = () => void refreshAll({ isBackground: true });
    window.addEventListener('focus', refreshOnFocus);
    return () => window.removeEventListener('focus', refreshOnFocus);
  }, [refreshAll, sessionUserId]);

  // Repairs prices of upcoming lessons after each full load, for example when an earlier batch failed.
  useEffect(() => {
    if (!isEditor || !loadedSchedule) {
      return;
    }

    const priceUpdates = collectFutureLessonPriceUpdates(loadedSchedule.lessons, loadedSchedule.students);
    if (!priceUpdates.length) {
      return;
    }

    let isActive = true;
    const generation = mutationGeneration.current;
    const isAuthorized = captureAuthorization();
    const isCurrent = () => isActive && generation === mutationGeneration.current && isAuthorized();

    setLessons((currentLessons) => mergeLessonUpdates(currentLessons, priceUpdates));
    lessonQueue
      .enqueue(async () => {
        if (isCurrent()) {
          await updateLessons(priceUpdates);
        }
      })
      .catch(() => {
        if (isCurrent()) {
          showStatus('Не удалось обновить цены будущих уроков. Обнови данные, чтобы повторить попытку.');
        }
      });

    return () => {
      isActive = false;
    };
  }, [captureAuthorization, isEditor, lessonQueue, loadedSchedule, showStatus]);

  /** Resolves to `true` when the change was written and still belongs to the current session. */
  async function runMutation({ queue, persist, rollback, describeError, isBlocking }: Mutation) {
    const isAuthorized = captureAuthorization();

    beginMutation();
    showStatus('');
    if (isBlocking) {
      setIsSaving(true);
    }

    try {
      await queue.enqueue(async () => {
        if (isAuthorized()) {
          await persist(isAuthorized);
        }
      });
      return isAuthorized();
    } catch (error) {
      if (isAuthorized()) {
        const isAboutStudents = queue === studentQueue;
        const mismatch = describeMismatch(error);
        rollback();
        showStatus(mismatch ?? describeError(error), isAboutStudents ? 'students' : 'schedule');
        if (mismatch) {
          // The page has just gone back to a state that is not the stored one.
          void (isAboutStudents
            ? loadStudentsForGeneration(beginRefresh())
            : loadLessonsForGeneration(beginRefresh(), true));
        }
      }
      return false;
    } finally {
      if (isBlocking) {
        setIsSaving(false);
      }
    }
  }

  function changeLessons(
    nextLessons: Lesson[],
    write: () => Promise<unknown>,
    describeError: (error: unknown) => string,
  ) {
    const previousLessons = lessons;
    setLessons(nextLessons);

    return runMutation({
      queue: lessonQueue,
      persist: async (isAuthorized) => {
        await write();
        if (isAuthorized()) {
          // Picks up edits made on other devices. Nobody waits for it, but it starts before the queue
          // moves on, so a full refresh that is waiting for the queue stays the newer one and wins.
          void loadLessonsForGeneration(beginRefresh(), true);
        }
      },
      rollback: () => setLessons(previousLessons),
      describeError,
      isBlocking: true,
    });
  }

  function changeStoredLessons(updates: LessonChanges[], failureMessage: string) {
    return changeLessons(
      mergeLessonUpdates(lessons, updates),
      async () => {
        const updatedIds = await updateLessons(updates);
        if (updatedIds.length < updates.length) {
          throw updatedIds.length ? new PartlySavedError() : new MissingRecordError();
        }
      },
      (error) => describeLessonSaveError(error, failureMessage),
    );
  }

  /**
   * The price stays frozen only while a lesson remains paid: the current one is taken at the moment of
   * the payment and again when the mark is removed.
   */
  function getCurrentPrice(lesson: Lesson, wasPaid: boolean) {
    const isFrozen = wasPaid && lesson.isPaid;
    return synchronizeUpcomingLessonPrice({ ...lesson, isPaid: isFrozen }, persistedStudents.current).basePriceKopecks;
  }

  /**
   * Starts saving and returns `null`, or returns the reason why the draft cannot be saved. Only the
   * difference from `original`, the lesson as the form received it, is written.
   */
  function saveLessonDraft(draft: DraftLesson, repeatMode: LessonRepeatMode, original: DraftLesson): string | null {
    const draftError = getLessonDraftError(draft);
    if (draftError) {
      return draftError;
    }

    if (draft.id) {
      const storedLesson = lessons.find((lesson) => lesson.id === draft.id);
      return storedLesson
        ? changeLesson(storedLesson, getChangedFields(original, trimDraft(draft)), 'Не удалось сохранить урок. Попробуй еще раз.')
        : 'Этого урока уже нет: его удалили на другом устройстве.';
    }

    const newLessons = createLessonsFromDraft(draft, repeatMode)
      .map((lesson) => ({ ...lesson, basePriceKopecks: getCurrentPrice(lesson, false) }));
    const placementError = getPlacementError(newLessons, lessons);
    if (placementError) {
      return placementError;
    }

    void changeLessons(
      sortLessons([...lessons, ...newLessons]),
      () => createLessons(newLessons),
      (error) => describeLessonSaveError(error, 'Не удалось сохранить урок. Попробуй еще раз.'),
    );
    return null;
  }

  /** Starts writing the changed fields and returns `null`, or returns why the lesson cannot be changed. */
  function changeLesson(storedLesson: Lesson, changes: Partial<Lesson>, failureMessage: string): string | null {
    const lesson = { ...storedLesson, ...changes };
    const basePriceKopecks = getCurrentPrice(lesson, storedLesson.isPaid);
    const update = {
      id: storedLesson.id,
      ...changes,
      ...(basePriceKopecks !== storedLesson.basePriceKopecks && { basePriceKopecks }),
    };

    // An old lesson may break today's rules. That must not get in the way of a note or a mark.
    const isMoved = 'date' in changes || 'time' in changes || 'durationMinutes' in changes;
    const placementError = isMoved ? getPlacementError([lesson], lessons) : null;
    if (placementError) {
      return placementError;
    }
    if (Object.keys(update).length > 1) {
      void changeStoredLessons([update], failureMessage);
    }
    return null;
  }

  /** Returns `false` and explains why when the lesson cannot be there. */
  function moveLesson(lesson: Lesson, date: string, time: string) {
    if (lesson.date === date && lesson.time === time) {
      return true;
    }

    const problem = changeLesson(lesson, { date, time }, 'Не удалось перенести урок. Попробуй еще раз.');
    if (problem) {
      showStatus(problem);
    }
    return !problem;
  }

  function markLessons(markedLessons: Lesson[], marks: LessonMarks) {
    void changeStoredLessons(
      markedLessons.map((lesson) => {
        // What was on the screen is what has been paid, even if a new price is still being written.
        const price = marks.isPaid ? lesson.basePriceKopecks : getCurrentPrice({ ...lesson, ...marks }, lesson.isPaid);
        const isPriceWritten = marks.isPaid || price !== lesson.basePriceKopecks;
        return { id: lesson.id, ...marks, ...(isPriceWritten && { basePriceKopecks: price }) };
      }),
      'Не удалось сохранить отметку. Попробуй еще раз.',
    );
  }

  function deleteLesson(lessonId: string) {
    const previousLessons = lessons;
    setLessons(lessons.filter((lesson) => lesson.id !== lessonId));
    void runMutation({
      queue: lessonQueue,
      persist: () => removeLesson(lessonId),
      rollback: () => setLessons(previousLessons),
      describeError: () => 'Не удалось удалить урок. Попробуй еще раз.',
      isBlocking: true,
    });
  }

  /** Deletes the lesson and its later weekly repeats after confirmation. Returns `false` when declined. */
  function deleteLessonSeries(lessonId: string) {
    const targetLesson = lessons.find((lesson) => lesson.id === lessonId);
    if (!targetLesson) {
      return false;
    }

    const lessonIds = new Set(findWeeklySeriesFrom(lessons, targetLesson).map((lesson) => lesson.id));
    if (!window.confirm(`Удалить этот урок и все будущие такие же занятия?\nБудет удалено: ${lessonIds.size}.`)) {
      return false;
    }

    void changeLessons(
      lessons.filter((lesson) => !lessonIds.has(lesson.id)),
      () => removeLessons([...lessonIds]),
      () => 'Не удалось удалить уроки. Попробуй еще раз.',
    ).then((isDeleted) => {
      if (isDeleted) {
        showStatus('Урок удален навсегда.');
      }
    });
    return true;
  }

  /** Expects a draft that passed `getNewStudentError`. Resolves to `false` when the student was not saved. */
  function addStudent(draft: DraftStudent) {
    const student: Student = {
      ...draft,
      id: crypto.randomUUID(),
      firstName: draft.firstName.trim(),
      lastName: draft.lastName.trim(),
      pricePerLesson: normalizePrice(draft.pricePerLesson),
    };

    setStudents(sortStudents([...students, student]));
    return runMutation({
      queue: studentQueue,
      persist: async (isAuthorized) => {
        await createStudent(student);
        if (isAuthorized()) {
          persistedStudents.current = sortStudents([...persistedStudents.current, student]);
          await loadStudentsForGeneration(beginRefresh());
        }
      },
      rollback: () => setStudents((current) => current.filter(({ id }) => id !== student.id)),
      describeError: () => 'Не удалось сохранить адепта. Попробуй еще раз.',
      isBlocking: true,
    });
  }

  /** Saves the price first and then applies it to the student's upcoming lessons. */
  function updateStudentPrice(student: Student, price: number) {
    const updatedStudent = { ...student, pricePerLesson: normalizePrice(price) };
    const replaceStudent = (current: Student[], replacement: Student) => (
      sortStudents(current.map((item) => (item.id === replacement.id ? replacement : item)))
    );

    setStudents((current) => replaceStudent(current, updatedStudent));
    void runMutation({
      queue: studentQueue,
      persist: async (isAuthorized) => {
        await saveStudentPrice(student.id, updatedStudent.pricePerLesson);
        if (!isAuthorized()) {
          return;
        }

        persistedStudents.current = replaceStudent(persistedStudents.current, updatedStudent);
        await applyPersistedPricesToLessons(isAuthorized);
        if (isAuthorized()) {
          await loadStudentsForGeneration(beginRefresh());
        }
      },
      rollback: () => {
        const persistedStudent = persistedStudents.current.find(({ id }) => id === student.id) ?? student;
        setStudents((current) => replaceStudent(current, persistedStudent));
      },
      describeError: () => 'Не удалось сохранить цену адепта. Попробуй еще раз.',
      isBlocking: false,
    });
  }

  /** The price itself is already saved, so a failure here is reported without undoing it. */
  async function applyPersistedPricesToLessons(isAuthorized: () => boolean) {
    try {
      await lessonQueue.enqueue(async () => {
        if (!isAuthorized()) {
          return;
        }

        const currentLessons = await loadLessons();
        const priceUpdates = collectFutureLessonPriceUpdates(currentLessons, persistedStudents.current);
        if (!isAuthorized() || !priceUpdates.length) {
          return;
        }

        setLessons((visibleLessons) => mergeLessonUpdates(visibleLessons, priceUpdates));
        await updateLessons(priceUpdates);
      });
    } catch {
      if (isAuthorized()) {
        showStatus(
          'Цена ученика сохранена, но не удалось обновить будущие уроки. Обнови данные, чтобы повторить попытку.',
          'students',
        );
      }
    }
  }

  function deleteStudent(student: Student) {
    setStudents((current) => current.filter(({ id }) => id !== student.id));
    void runMutation({
      queue: studentQueue,
      persist: async (isAuthorized) => {
        await removeStudent(student.id);
        if (isAuthorized()) {
          persistedStudents.current = persistedStudents.current.filter(({ id }) => id !== student.id);
        }
      },
      rollback: () => setStudents((current) => sortStudents([...current, student])),
      describeError: () => 'Не удалось удалить адепта. Попробуй еще раз.',
      isBlocking: true,
    });
  }

  /** Reads everything that is stored, once pending changes are written. Rejects rather than return a part. */
  async function loadStoredSchedule(): Promise<ScheduleContents> {
    await Promise.all([lessonQueue.drain(), studentQueue.drain()]);
    const [storedLessons, storedStudents] = await Promise.all([loadLessons(), loadStudents()]);
    return { lessons: storedLessons, students: storedStudents };
  }

  /**
   * Replaces everything that is stored. Rejects when this was refused or when its result is unknown, so
   * the page reads the schedule again in any case.
   */
  async function replaceStoredSchedule(contents: ScheduleContents) {
    const isAuthorized = captureAuthorization();
    beginMutation();
    setIsSaving(true);
    try {
      // In this order, because a price change holds the queue of students while it waits for the lessons.
      await studentQueue.enqueue(() => lessonQueue.enqueue(async () => {
        if (!isAuthorized()) {
          throw new Error('The session has changed.');
        }
        await restoreSchedule(contents);
      }));
    } finally {
      setIsSaving(false);
      await refreshAll();
    }
  }

  return {
    sessionUserId,
    isEditor,
    areLessonsLoaded,
    lessons,
    students,
    isLoading,
    isSaving,
    statusMessage: status.text,
    studentStatusMessage: status.topic === 'students' ? status.text : '',
    startSession,
    showStatus,
    refreshAll,
    loadStoredSchedule,
    replaceStoredSchedule,
    saveLessonDraft,
    moveLesson,
    markLessons,
    deleteLesson,
    deleteLessonSeries,
    addStudent,
    updateStudentPrice,
    deleteStudent,
  };
}

/** Explains an error after which the stored data differ from what the page remembers, or returns `null`. */
function describeMismatch(error: unknown) {
  if (error instanceof PartlySavedError) {
    return 'Сохранилась только часть изменений. Проверь расписание и повтори.';
  }
  // The database answers the same when a record is gone and when the rights are.
  return error instanceof MissingRecordError
    ? 'Изменение не сохранено: запись удалили на другом устройстве или у тебя больше нет прав на неё.'
    : null;
}

/** Explains why lessons cannot take their places, or returns `null`. */
function getPlacementError(candidates: Lesson[], lessons: Lesson[]) {
  if (!candidates.every(isLessonWithinSchedule)) {
    return LESSON_OUT_OF_BOUNDS_MESSAGE;
  }

  const conflicts = findLessonConflicts(candidates, lessons);
  if (!conflicts.length) {
    return null;
  }
  if (candidates.length === 1) {
    return LESSON_CONFLICT_MESSAGE;
  }
  const conflictingSlots = new Set(conflicts.map(({ date, time }) => `${formatNumericDate(date)} ${time}`));
  return `Конфликт времени: ${[...conflictingSlots].join(', ')}.`;
}

export type ScheduleData = ReturnType<typeof useScheduleData>;
