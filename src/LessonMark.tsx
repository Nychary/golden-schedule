import { CheckCheck, Coins, Hourglass } from 'lucide-react';
import { describeMarks, isAwaitingPayment } from './income';
import type { Lesson } from './types';

/** The sign in the corner of a small card, which has no room for words. */
export function LessonMark({ lesson }: { lesson: Lesson }) {
  const label = describeMarks(lesson);
  if (!label) {
    return null;
  }

  const Icon = isAwaitingPayment(lesson) ? Hourglass : lesson.isHeld ? CheckCheck : Coins;
  return (
    <span className="lesson-mark" role="img" aria-label={label} title={label}>
      <Icon size={15} aria-hidden="true" />
    </span>
  );
}
