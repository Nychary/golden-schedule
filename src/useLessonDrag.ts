import { useState } from 'react';
import { getDropTime } from './scheduleGrid';
import type { Lesson } from './types';

/** Dragging a lesson card to another day and hour; every view decides itself where a card can be dropped. */
export function useLessonDrag(
  lessons: Lesson[],
  onMoveLesson: (lesson: Lesson, date: string, time: string) => void,
) {
  const [draggedLessonId, setDraggedLessonId] = useState<string | null>(null);

  function dropLesson(date: string, rowTime: string) {
    const draggedLesson = lessons.find((lesson) => lesson.id === draggedLessonId);
    if (draggedLesson) {
      onMoveLesson(draggedLesson, date, getDropTime(draggedLesson, rowTime));
    }
    setDraggedLessonId(null);
  }

  return {
    startDrag: (lesson: Lesson) => setDraggedLessonId(lesson.id),
    endDrag: () => setDraggedLessonId(null),
    dropLesson,
  };
}
