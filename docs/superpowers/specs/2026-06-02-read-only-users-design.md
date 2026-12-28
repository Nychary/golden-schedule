# Read-only users access design

## Goal

Create read-only access for two Supabase Auth users:

- `reader-1@example.com`
- `reader-2@example.com`

These users must be able to log in and view the existing schedule and students. They must not be able to create, edit, move, or delete lessons, students, or student prices.

## Current state

The app signs users in with Supabase Auth using email and password. The database currently grants all authenticated users full `select`, `insert`, `update`, and `delete` access to `public.lessons` and `public.students` through RLS policies.

There is no existing profile or role table, so all authenticated accounts are effectively editors.

## Recommended approach

Add a `public.user_roles` table keyed by `user_id`, with an `email` column for easier admin work and an `access_level` value of `editor` or `readonly`.

The RLS model will be:

- Authenticated users can read `lessons` and `students`.
- Authenticated users can write `lessons` and `students` only when their role is `editor`.
- Existing authenticated users without a row in `user_roles` remain editors for backward compatibility.
- The two requested email addresses are treated as `readonly` by email fallback and also get `readonly` rows when the Auth users exist.

This protects writes at the database level. The UI will also hide or disable editing actions for read-only users so the app feels intentional instead of showing controls that fail.

## Database design

Create `public.user_roles`:

- `user_id uuid primary key references auth.users(id) on delete cascade`
- `email text not null unique`
- `access_level text not null check (access_level in ('editor', 'readonly'))`
- `created_at timestamptz not null default now()`
- `updated_at timestamptz not null default now()`

Enable RLS on `user_roles`.

Allow authenticated users to read only their own role row. Do not allow client-side inserts, updates, or deletes for role rows.

Create a helper function such as `public.current_user_access_level()` that returns:

- the current user's role from `user_roles`, when a row exists;
- `readonly` for the two requested email addresses, even if the role row has not been inserted yet;
- `editor` when no row exists, preserving current behavior for existing accounts.

Update `lessons` and `students` policies:

- `select`: `to authenticated using (true)`
- `insert/update/delete`: only when `public.current_user_access_level() = 'editor'`

Grant table privileges needed for authenticated access, but rely on RLS to restrict row operations.

## User provisioning

Supabase Auth users still need to be created with email and password. The project currently has only the anon key, so Auth user creation cannot be done safely from this repo unless a service role key or dashboard access is provided.

Provisioning path:

1. Create Auth users in Supabase Dashboard for both email addresses.
2. Choose temporary passwords.
3. Run the role assignment SQL after the users exist:
   - find each user in `auth.users` by email;
   - upsert a `readonly` row into `public.user_roles`.

## Frontend design

The frontend should load the current user's access level after authentication.

For read-only users:

- calendar slots do not open the lesson editor;
- lesson cards are not draggable;
- drop handling does not move lessons;
- lesson creation, saving, and deletion are blocked;
- student creation, deletion, and price editing are hidden or disabled;
- the students modal can still be opened to view students and prices.

For editors:

- existing behavior stays the same.

In local mode without Supabase configured, the app should treat the user as an editor so development remains convenient.

## Error handling

If role loading fails, default to the safest client behavior: read-only UI. Database policies still enforce the authoritative access decision.

If a read-only user somehow triggers a write request, Supabase should reject it through RLS and the app should show the existing save/delete failure messages.

## Testing

Add focused tests for the storage/helper logic if a new role-loading helper is added.

Build verification:

- `npm test`
- `npm run build`

Manual Supabase verification:

- editor user can create, update, move, and delete lessons;
- readonly user can log in and read lessons/students;
- readonly user cannot write through the UI;
- readonly user cannot write through direct Supabase requests using their session.

## Out of scope

This change does not define or store passwords in the repository.

This change does not make anonymous users able to read data.

This change does not introduce multiple tenant calendars or per-student visibility rules.
