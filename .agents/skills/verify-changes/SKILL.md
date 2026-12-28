---
name: verify-changes
description: Use before saying that a change in golden-schedule is finished, fixed or safe to publish. Covers the automatic checks, running them without Node, the browser check, the database check and proving that a new test can fail.
---

# Verify changes

Report only what you ran and read in this session. Name every step you skipped.

## 1. Automatic checks

```bash
npm run check   # eslint, types, unused code, duplicates, tests
npm run build
```

GitHub runs the same commands before publishing. If `package.json` changed, run `npm ci` in a clean copy too: it fails when the lock file is out of date.

Without Node on the computer, use Docker. Keep `node_modules` in a volume, because a Windows folder mounted into Linux is slow and needs other binaries:

```bash
docker run -d --name golden-schedule-dev -p 127.0.0.1:5173:5173 -v "$PWD":/app -v golden-schedule-node-modules:/app/node_modules -w /app node:22-bookworm-slim sleep infinity
docker exec golden-schedule-dev npm ci
docker exec golden-schedule-dev npm run check
```

In Git Bash put `MSYS_NO_PATHCONV=1` before `docker`, or paths such as `/app` are rewritten. Remove the container and the volume when you finish.

## 2. Prove that a new test can fail

A test written after the fix may pass for any code. Break the fix in a copy of the project, run the test, and expect it to fail. Typing the value a field already holds, for example, triggers no change in React, so such a test proves nothing.

## 3. Browser

Check the production build, which is what visitors get: `npm run build`, then `npm run preview`. Without `.env.local` the app runs in the local mode, where any password opens it and the data stays in the browser.

Look at:

- light and dark themes, a wide window and a phone width of 375 pixels;
- creating, editing, moving and deleting a lesson; a weekly series; the student list and prices;
- every dialog: it fits the screen, closes with Escape and a click outside, and the focus returns to its button;
- the login screen, `#/schedule/<token>` and a damaged public link;
- the console: no errors.

Known traps of automated browsers:

- A tab without focus sends no `blur`, so a price that is saved on `blur` seems lost. Use real clicks.
- Phone emulation changes `devicePixelRatio`. The app reads this as page zoom and scales the calendar. Open a new tab after the emulation.
- A scripted mouse drag may end without `drop`. Compare with the previous version before calling it a bug.

## 4. Database

After any change in `supabase/schema.sql`:

```bash
bash .agents/skills/verify-changes/check-database.sh
```

It needs Docker and runs the script twice on a temporary PostgreSQL without a network. It checks that roles survive, strangers can only read, deleted students stay deleted and the public week hides private fields. Extend it together with the schema.

Then remind the user to run `supabase/schema.sql` in the Supabase SQL Editor before the site is published.
