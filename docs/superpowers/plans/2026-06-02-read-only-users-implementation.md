# Read-only Users Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Supabase-backed read-only access for `reader-1@example.com` and `reader-2@example.com`.

**Architecture:** Supabase RLS is the source of truth for write permissions. A small frontend access-control helper loads the current user's role and the React UI uses that role to hide or disable editing actions.

**Tech Stack:** React 18, TypeScript, Vite, Vitest, Supabase Auth, Supabase Postgres RLS.

---

## File Structure

- Modify: `supabase/schema.sql`
  - Adds `public.user_roles`, access-level helper SQL, RLS policies, grants, and readonly role assignments for the two requested emails.
- Create: `src/accessControl.ts`
  - Owns the frontend `AccessLevel` type, role normalization, editor checks, and Supabase RPC call.
- Create: `src/accessControl.test.ts`
  - Tests access-level normalization and RPC loading behavior.
- Modify: `src/App.tsx`
  - Loads the current access level after authentication.
  - Defaults to a read-only UI on role-load failure.
  - Blocks lesson/student writes in event handlers.
  - Disables edit affordances for read-only users.

## Dirty Tree Note

The repository has pre-existing modified files, including `src/App.tsx`. Do not run broad commands like `git add .` for implementation work. Do not commit automatically after tasks that touch files with pre-existing user changes. If a commit is requested later, stage only reviewed hunks.

---

### Task 1: Add Frontend Access-Control Helper

**Files:**
- Create: `src/accessControl.ts`
- Create: `src/accessControl.test.ts`

- [ ] **Step 1: Write the failing access-control tests**

Create `src/accessControl.test.ts` with:

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

const supabaseMocks = vi.hoisted(() => ({
  rpc: vi.fn(),
}));

vi.mock('./supabaseClient', () => ({
  supabase: {
    rpc: supabaseMocks.rpc,
  },
}));

import { canEdit, loadCurrentAccessLevel, normalizeAccessLevel } from './accessControl';

describe('access control', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('treats readonly as non-editable', () => {
    expect(normalizeAccessLevel('readonly')).toBe('readonly');
    expect(canEdit('readonly')).toBe(false);
  });

  it('treats editor and unknown values as editable defaults', () => {
    expect(normalizeAccessLevel('editor')).toBe('editor');
    expect(normalizeAccessLevel(null)).toBe('editor');
    expect(normalizeAccessLevel('unexpected')).toBe('editor');
    expect(canEdit('editor')).toBe(true);
  });

  it('loads the current access level from Supabase RPC', async () => {
    supabaseMocks.rpc.mockResolvedValue({ data: 'readonly', error: null });

    await expect(loadCurrentAccessLevel()).resolves.toBe('readonly');
    expect(supabaseMocks.rpc).toHaveBeenCalledWith('current_user_access_level');
  });

  it('throws Supabase RPC errors so the app can fall back to read-only UI', async () => {
    supabaseMocks.rpc.mockResolvedValue({ data: null, error: new Error('role load failed') });

    await expect(loadCurrentAccessLevel()).rejects.toThrow('role load failed');
  });
});
```

- [ ] **Step 2: Run the new test and verify it fails**

Run:

```bash
npm test -- src/accessControl.test.ts
```

Expected: FAIL because `src/accessControl.ts` does not exist yet.

- [ ] **Step 3: Implement `src/accessControl.ts`**

Create `src/accessControl.ts` with:

```ts
import { supabase } from './supabaseClient';

export type AccessLevel = 'editor' | 'readonly';

export function normalizeAccessLevel(accessLevel: unknown): AccessLevel {
  return accessLevel === 'readonly' ? 'readonly' : 'editor';
}

export function canEdit(accessLevel: AccessLevel) {
  return accessLevel === 'editor';
}

export async function loadCurrentAccessLevel(): Promise<AccessLevel> {
  if (!supabase) {
    return 'editor';
  }

  const { data, error } = await supabase.rpc('current_user_access_level');

  if (error) {
    throw error;
  }

  return normalizeAccessLevel(data);
}
```

- [ ] **Step 4: Run the access-control test and verify it passes**

Run:

```bash
npm test -- src/accessControl.test.ts
```

Expected: PASS for all tests in `src/accessControl.test.ts`.

---

### Task 2: Add Supabase Role Table and RLS Enforcement

**Files:**
- Modify: `supabase/schema.sql`

- [ ] **Step 1: Add role table and helper SQL**

In `supabase/schema.sql`, after the `students` table setup and before trigger definitions, add:

```sql
create table if not exists public.user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  access_level text not null check (access_level in ('editor', 'readonly')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.current_user_access_level()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select user_roles.access_level
      from public.user_roles
      where user_roles.user_id = auth.uid()
      limit 1
    ),
    case
      when lower(auth.jwt() ->> 'email') in (
        'reader-1@example.com',
        'reader-2@example.com'
      ) then 'readonly'
      else 'editor'
    end
  );
$$;
```

- [ ] **Step 2: Add updated-at trigger for `user_roles`**

Near the existing trigger setup, include `user_roles` alongside `lessons` and `students`:

```sql
drop trigger if exists lessons_set_updated_at on public.lessons;
drop trigger if exists students_set_updated_at on public.students;
drop trigger if exists user_roles_set_updated_at on public.user_roles;

create trigger lessons_set_updated_at
before update on public.lessons
for each row
execute function public.set_updated_at();

create trigger students_set_updated_at
before update on public.students
for each row
execute function public.set_updated_at();

create trigger user_roles_set_updated_at
before update on public.user_roles
for each row
execute function public.set_updated_at();
```

- [ ] **Step 3: Enable RLS and policies for `user_roles`**

After enabling RLS on `lessons` and `students`, add:

```sql
alter table public.user_roles enable row level security;

drop policy if exists "Authenticated can read own role" on public.user_roles;

create policy "Authenticated can read own role"
on public.user_roles
for select
to authenticated
using (user_id = auth.uid());
```

- [ ] **Step 4: Replace write policies for `lessons`**

Replace the existing authenticated write policies for `lessons` with editor-only policies:

```sql
create policy "Authenticated editors can create lessons"
on public.lessons
for insert
to authenticated
with check (public.current_user_access_level() = 'editor');

create policy "Authenticated editors can update lessons"
on public.lessons
for update
to authenticated
using (public.current_user_access_level() = 'editor')
with check (public.current_user_access_level() = 'editor');

create policy "Authenticated editors can delete lessons"
on public.lessons
for delete
to authenticated
using (public.current_user_access_level() = 'editor');
```

Keep the existing read policy:

```sql
create policy "Authenticated can read lessons"
on public.lessons
for select
to authenticated
using (true);
```

- [ ] **Step 5: Replace write policies for `students`**

Replace the existing authenticated write policies for `students` with editor-only policies:

```sql
create policy "Authenticated editors can create students"
on public.students
for insert
to authenticated
with check (public.current_user_access_level() = 'editor');

create policy "Authenticated editors can update students"
on public.students
for update
to authenticated
using (public.current_user_access_level() = 'editor')
with check (public.current_user_access_level() = 'editor');

create policy "Authenticated editors can delete students"
on public.students
for delete
to authenticated
using (public.current_user_access_level() = 'editor');
```

Keep the existing read policy:

```sql
create policy "Authenticated can read students"
on public.students
for select
to authenticated
using (true);
```

- [ ] **Step 6: Make policy drops idempotent**

In the policy-drop section, include both old and new policy names:

```sql
drop policy if exists "Authenticated can create lessons" on public.lessons;
drop policy if exists "Authenticated can update lessons" on public.lessons;
drop policy if exists "Authenticated can delete lessons" on public.lessons;
drop policy if exists "Authenticated editors can create lessons" on public.lessons;
drop policy if exists "Authenticated editors can update lessons" on public.lessons;
drop policy if exists "Authenticated editors can delete lessons" on public.lessons;
drop policy if exists "Authenticated can create students" on public.students;
drop policy if exists "Authenticated can update students" on public.students;
drop policy if exists "Authenticated can delete students" on public.students;
drop policy if exists "Authenticated editors can create students" on public.students;
drop policy if exists "Authenticated editors can update students" on public.students;
drop policy if exists "Authenticated editors can delete students" on public.students;
```

- [ ] **Step 7: Add grants and revoke anon role access**

Near the existing grants/revokes, include:

```sql
revoke select, insert, update, delete on public.user_roles from anon;

grant select on public.user_roles to authenticated;
grant execute on function public.current_user_access_level() to authenticated;
```

Keep:

```sql
grant select, insert, update, delete on public.lessons to authenticated;
grant select, insert, update, delete on public.students to authenticated;
```

RLS will block writes for read-only users even though table privileges exist.

- [ ] **Step 8: Add readonly role assignment SQL**

At the end of `supabase/schema.sql`, add:

```sql
insert into public.user_roles (user_id, email, access_level)
select auth_users.id, auth_users.email, 'readonly'
from auth.users as auth_users
where lower(auth_users.email) in (
  'reader-1@example.com',
  'reader-2@example.com'
)
on conflict (user_id) do update
set
  email = excluded.email,
  access_level = excluded.access_level;
```

This insert only creates rows after the matching Supabase Auth users exist. If the users do not exist yet, the statement inserts zero rows and must be run again after user creation.

- [ ] **Step 9: Run SQL syntax sanity check through build tools**

There is no local Supabase CLI in this workspace. Run the existing test suite after schema edits:

```bash
npm test
```

Expected: PASS for Vitest tests. This does not execute SQL, but catches encoding and TypeScript-related regressions tied to checked files.

---

### Task 3: Load Role in the React App

**Files:**
- Modify: `src/App.tsx`

- [ ] **Step 1: Import access-control helpers**

Update imports near the top of `src/App.tsx`:

```ts
import { canEdit, loadCurrentAccessLevel, type AccessLevel } from './accessControl';
```

- [ ] **Step 2: Add access-level state**

Inside `App`, near the other auth state:

```ts
const [accessLevel, setAccessLevel] = useState<AccessLevel>('readonly');
```

Then add:

```ts
const isEditor = canEdit(accessLevel);
```

- [ ] **Step 3: Reset access level with private state**

Update `clearPrivateState` so logout and missing sessions return the UI to safe read-only mode:

```ts
function clearPrivateState() {
  setLessons([]);
  setStudents([]);
  setDraft(null);
  setIsStudentManagerOpen(false);
  setDraggedLessonId(null);
  setAccessLevel('readonly');
  setStatusMessage('');
}
```

- [ ] **Step 4: Treat local mode as editor**

In the existing `if (!supabase)` branch of the auth effect, set editor access:

```ts
if (!supabase) {
  setAccessLevel('editor');
  setIsAuthenticated(true);
  setIsAuthLoading(false);
  return;
}
```

- [ ] **Step 5: Load access level after authentication**

Add this effect after the auth-state effect:

```ts
useEffect(() => {
  let isMounted = true;

  if (!isAuthenticated) {
    setAccessLevel('readonly');
    return;
  }

  loadCurrentAccessLevel()
    .then((loadedAccessLevel) => {
      if (isMounted) {
        setAccessLevel(loadedAccessLevel);
      }
    })
    .catch(() => {
      if (isMounted) {
        setAccessLevel('readonly');
      }
    });

  return () => {
    isMounted = false;
  };
}, [isAuthenticated]);
```

- [ ] **Step 6: Run TypeScript build check**

Run:

```bash
npm run build
```

Expected: PASS TypeScript compilation. UI behavior is not fully wired yet, but imports and state should compile.

---

### Task 4: Block Write Handlers for Read-only Users

**Files:**
- Modify: `src/App.tsx`

- [ ] **Step 1: Guard lesson editor opening**

Update `openEditor`:

```ts
function openEditor(date: string, time: string) {
  if (!isEditor) {
    return;
  }

  const existingLesson = lessons.find((lesson) => lesson.date === date && lesson.time === time);
  setDraft(existingLesson ?? createEmptyLesson(date, time));
  setLessonRepeatMode('single');
}
```

- [ ] **Step 2: Guard lesson writes**

At the start of `saveLesson`, after `event.preventDefault();`, add:

```ts
if (!isEditor) {
  return;
}
```

At the start of `deleteLesson`, add:

```ts
if (!isEditor) {
  return;
}
```

At the start of `deleteLessonForever`, add:

```ts
if (!isEditor) {
  return;
}
```

At the start of `moveLesson`, add:

```ts
if (!isEditor) {
  return;
}
```

- [ ] **Step 3: Guard student writes**

At the start of `saveStudent`, after `event.preventDefault();`, add:

```ts
if (!isEditor) {
  return;
}
```

At the start of `updateStudentPrice`, add:

```ts
if (!isEditor) {
  return;
}
```

At the start of `deleteStudent`, add:

```ts
if (!isEditor) {
  return;
}
```

- [ ] **Step 4: Run tests**

Run:

```bash
npm test
```

Expected: PASS. These guards are mostly UI behavior, so this is regression coverage rather than a direct behavior proof.

---

### Task 5: Disable Read-only Editing Affordances

**Files:**
- Modify: `src/App.tsx`

- [ ] **Step 1: Disable slot editing and drag/drop**

In the slot `<button>`, change event handlers and disabled state to:

```tsx
onClick={() => {
  if (isEditor) {
    openEditor(day, time);
  }
}}
onDragOver={(event) => {
  if (isEditor) {
    event.preventDefault();
  }
}}
onDrop={() => {
  if (isEditor && draggedLessonId) {
    const draggedLesson = lessons.find((lesson) => lesson.id === draggedLessonId);
    const targetTime =
      draggedLesson && time !== '20:00' ? `${time.slice(0, 2)}:${draggedLesson.time.slice(3, 5)}` : time;
    void moveLesson(draggedLessonId, day, targetTime);
    setDraggedLessonId(null);
  }
}}
disabled={isLoading || isSaving || !isEditor}
```

- [ ] **Step 2: Disable lesson-card editing and dragging**

In each `lesson-card`, change the draggable and click/drag handlers to:

```tsx
draggable={isEditor && !isSaving}
onClick={(event) => {
  event.stopPropagation();
  if (isEditor) {
    openEditor(day, lesson.time);
  }
}}
onDragStart={(event) => {
  event.stopPropagation();
  if (isEditor) {
    setDraggedLessonId(lesson.id);
  }
}}
```

Keep:

```tsx
onDragEnd={() => setDraggedLessonId(null)}
```

- [ ] **Step 3: Hide empty-slot plus icon for read-only users**

Replace the empty-slot rendering with:

```tsx
<span className="empty-slot">
  {isEditor && <Plus size={15} aria-hidden="true" />}
</span>
```

- [ ] **Step 4: Hide the add-student shortcut from read-only users**

Replace:

```tsx
{!studentOptions.length && (
```

with:

```tsx
{isEditor && !studentOptions.length && (
```

- [ ] **Step 5: Run build**

Run:

```bash
npm run build
```

Expected: PASS TypeScript compilation.

---

### Task 6: Make Student Modal Read-only Friendly

**Files:**
- Modify: `src/App.tsx`

- [ ] **Step 1: Hide the student creation form for read-only users**

Wrap the existing student form with:

```tsx
{isEditor && (
  <form className="student-form" onSubmit={saveStudent}>
    ...
  </form>
)}
```

Keep the form contents unchanged inside the conditional.

- [ ] **Step 2: Make price fields non-editable for read-only users**

In the student price `<input>`, add `disabled={!isEditor}` and guard handlers:

```tsx
<input
  type="number"
  min="0"
  step="50"
  value={student.pricePerLesson}
  disabled={!isEditor}
  onChange={(event) => {
    if (!isEditor) {
      return;
    }

    const pricePerLesson = normalizePrice(event.target.value);
    setStudents((currentStudents) =>
      sortStudents(currentStudents.map((currentStudent) => (currentStudent.id === student.id ? { ...currentStudent, pricePerLesson } : currentStudent))),
    );
  }}
  onBlur={(event) => {
    if (isEditor) {
      void updateStudentPrice(student.id, normalizePrice(event.target.value));
    }
  }}
/>
```

- [ ] **Step 3: Hide student delete buttons for read-only users**

Wrap the delete button with:

```tsx
{isEditor && (
  <button type="button" className="icon-button small-icon-button" onClick={() => void deleteStudent(student.id)} title="РЈРґР°Р»РёС‚СЊ Р°РґРµРїС‚Р°">
    <Trash2 size={15} />
  </button>
)}
```

- [ ] **Step 4: Run tests and build**

Run:

```bash
npm test
npm run build
```

Expected: PASS for both commands.

---

### Task 7: Supabase Provisioning and Verification

**Files:**
- No local file changes unless the user provides service role credentials.

- [ ] **Step 1: Confirm Auth users exist**

In Supabase Dashboard:

1. Open Authentication.
2. Open Users.
3. Create users for:
   - `reader-1@example.com`
   - `reader-2@example.com`
4. Assign temporary passwords.
5. If email confirmation is enabled, mark the users confirmed or send invite/reset links.

- [ ] **Step 2: Apply schema**

In Supabase SQL Editor, run the complete updated `supabase/schema.sql`.

Expected:

- no SQL errors;
- `public.user_roles` exists;
- `public.current_user_access_level()` exists;
- two rows exist in `public.user_roles` if the Auth users already existed;
- the two requested email addresses resolve to `readonly` even if role insertion needs to be rerun later.

- [ ] **Step 3: Verify role rows**

Run in Supabase SQL Editor:

```sql
select email, access_level
from public.user_roles
where lower(email) in (
  'reader-1@example.com',
  'reader-2@example.com'
)
order by email;
```

Expected:

```text
reader-2@example.com | readonly
reader-1@example.com | readonly
```

- [ ] **Step 4: Manual UI verification**

Use one editor account and one readonly account:

- editor can create a lesson;
- editor can move a lesson by drag/drop;
- editor can delete a lesson;
- editor can add a student;
- editor can change a student price;
- readonly user can log in;
- readonly user can see lessons and students;
- readonly user cannot open the lesson editor by clicking calendar slots or lesson cards;
- readonly user cannot drag lesson cards;
- readonly user cannot see the student creation form;
- readonly user cannot edit student prices;
- readonly user cannot see student delete buttons.

- [ ] **Step 5: Direct RLS write rejection check**

In Supabase SQL Editor, simulate the readonly user under the `authenticated` role:

```sql
begin;

set local role authenticated;

select set_config(
  'request.jwt.claim.sub',
  (
    select auth_users.id::text
    from auth.users as auth_users
    where lower(auth_users.email) = 'reader-1@example.com'
    limit 1
  ),
  true
);

select count(*) from public.lessons;

insert into public.lessons (student, subject, lesson_date, lesson_time, note)
values ('RLS check', 'english', '2026-06-02', '12:00', 'readonly should fail');

rollback;
```

Expected:

- `select count(*) from public.lessons;` succeeds;
- `insert into public.lessons ...` fails with a row-level security error such as `new row violates row-level security policy for table "lessons"`;
- run `rollback;` after the failed transaction if Supabase leaves the transaction open.

---

## Final Verification

- [ ] Run:

```bash
npm test
```

Expected: PASS.

- [ ] Run:

```bash
npm run build
```

Expected: PASS.

- [ ] Inspect changed files:

```bash
git diff -- supabase/schema.sql src/accessControl.ts src/accessControl.test.ts src/App.tsx
```

Expected:

- schema contains `user_roles`, `current_user_access_level`, editor-only write policies, and readonly upsert SQL;
- `src/accessControl.ts` contains only role helper logic;
- `src/App.tsx` gates write actions with `isEditor`;
- no passwords or service role keys are committed or printed.
