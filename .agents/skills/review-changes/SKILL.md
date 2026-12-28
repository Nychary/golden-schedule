---
name: review-changes
description: Use when reviewing a diff, a branch or a large refactor of golden-schedule, your own or someone else's. Lists what breaks in this project, how to confirm a finding and how to brief an independent reviewer.
---

# Review changes

Look for behaviour that is wrong or lost, not for style: the linters own the style.

## Method

1. Read the whole diff, then the files around it. For a refactor, open the old version next to the new one (`git show main:<path>`) and compare messages, disabled states, validation, keyboard and drag behaviour.
2. Go through the list below. For each point follow the code path to its end.
3. Keep a finding only with a concrete scenario: these steps, this wrong result. Say whether the old version did the same.
4. Confirm it with a failing test before fixing. Afterwards break the fix once and see the test fail.
5. For a large change, ask a separate agent with a fresh context to review it. Give it the paths, the intended behaviour changes and this file, not your conclusions. Check each of its findings yourself.

## What breaks here

**Saving and loading (`useScheduleData.ts`)**
- Two operations overlap: a save with a refresh on window focus, a slow save with a fast one, a refresh with a change of a student. Which answer wins, and is the other one repeated?
- A save fails. Does the screen return to the stored state without undoing newer changes, and does the reason stay visible?
- The user signs out or loses rights during an `await`. Is anything written or shown afterwards?
- What the user types while a save is running must survive it.

**Dates and time**
- The day near midnight in time zones far from UTC, the change to daylight saving time, Sunday as the last day of the week, an empty or incomplete date field.
- A page that stays open into the next day or week.

**Prices**
- Past lessons never change. A lesson of 90 minutes costs a whole number of kopecks. An empty price field is not zero.

**Rights and private data**
- Every new write has a policy in `schema.sql`, and the default stays read-only.
- The public week returns only the student label, subject, date, time and duration.
- No personal data in the code, tests, documents or logs.

**Volume**
- More than 1000 lessons. A request or a sort inside a loop over lessons.
- New images: visitors download them, so add a WebP copy through `scripts/optimize-images.mjs`.

**Interface**
- 375 pixels wide, dark theme, long names, the read-only role.
- Dialogs over dialogs, and a message that a dialog covers.

**Tests and documents**
- A test that cannot fail, or that repeats the implementation.
- `README.md`, `AGENTS.md` and comments that no longer match the code.

## Report

Order findings by severity. For each give `file:line`, the scenario, whether it is new, and how it was confirmed. List what you checked and found clean, and what you did not check.
