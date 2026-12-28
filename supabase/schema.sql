create extension if not exists pgcrypto;

create table if not exists public.lessons (
  id uuid primary key default gen_random_uuid(),
  student text not null,
  subject text not null check (subject in ('english', 'physics')),
  lesson_date date not null,
  lesson_time time not null,
  duration_minutes smallint not null default 60,
  base_price_kopecks integer not null default 0,
  note text not null default '',
  topic text not null default '',
  homework text not null default '',
  is_held boolean not null default false,
  is_paid boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  first_name text not null,
  last_name text not null default '',
  subject text not null check (subject in ('english', 'physics')),
  price_per_lesson integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.students
add column if not exists price_per_lesson integer not null default 0;

do $$
declare
  has_duration_minutes boolean;
  has_base_price_kopecks boolean;
begin
  select exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'lessons'
      and column_name = 'duration_minutes'
  ) into has_duration_minutes;

  select exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'lessons'
      and column_name = 'base_price_kopecks'
  ) into has_base_price_kopecks;

  if not has_duration_minutes then
    alter table public.lessons
    add column duration_minutes smallint not null default 60;
  end if;

  if not has_base_price_kopecks then
    alter table public.lessons
    add column base_price_kopecks integer;

    update public.lessons as lesson
    set base_price_kopecks = student.price_per_lesson * 100
    from public.students as student
    where student.subject = lesson.subject
      and trim(concat_ws(' ', student.first_name, student.last_name)) = trim(lesson.student);

    update public.lessons
    set base_price_kopecks = 0
    where base_price_kopecks is null;

    alter table public.lessons
    alter column base_price_kopecks set default 0;

    alter table public.lessons
    alter column base_price_kopecks set not null;
  end if;
end;
$$;

alter table public.lessons
add column if not exists topic text not null default '',
add column if not exists homework text not null default '',
add column if not exists is_held boolean not null default false,
add column if not exists is_paid boolean not null default false;

alter table public.lessons
drop constraint if exists lessons_duration_minutes_check;

alter table public.lessons
add constraint lessons_duration_minutes_check
check (duration_minutes in (60, 90));

alter table public.lessons
drop constraint if exists lessons_base_price_kopecks_check;

update public.lessons
set base_price_kopecks = 0
where base_price_kopecks < 0
  or (base_price_kopecks::bigint * duration_minutes::bigint) % 60::bigint <> 0;

alter table public.lessons
add constraint lessons_base_price_kopecks_check
check (
  base_price_kopecks >= 0
  and (base_price_kopecks::bigint * duration_minutes::bigint) % 60::bigint = 0
);

alter table public.students
drop constraint if exists students_price_per_lesson_check;

-- The site has always shown and charged a negative price as zero.
update public.students
set price_per_lesson = 0
where price_per_lesson < 0;

alter table public.students
add constraint students_price_per_lesson_check
check (price_per_lesson >= 0);

-- The calendar, the public week and the check for overlapping lessons all look lessons up by date.
create index if not exists lessons_date_time
on public.lessons (lesson_date, lesson_time);

create unique index if not exists students_subject_name_unique
on public.students (subject, first_name, last_name);

create table if not exists public.user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  access_level text not null check (access_level in ('editor', 'readonly')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.schedule_shares (
  token uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users(id),
  revoked_at timestamptz
);

create unique index if not exists schedule_shares_one_active
on public.schedule_shares ((true))
where revoked_at is null;

alter table public.schedule_shares enable row level security;
revoke all on public.schedule_shares from anon, authenticated;

-- An earlier version of this script decided the level of an account without a row in user_roles by
-- itself, and it was usually 'editor'. Before the rule below replaces that one, the level every
-- existing account has right now is written down. An account without an email cannot be recorded in
-- user_roles and becomes read-only; no account gains rights.
do $$
declare
  account record;
begin
  if to_regprocedure('public.current_user_access_level()') is null then
    return;
  end if;

  for account in
    select users.id, users.email
    from auth.users as users
    where users.email is not null
      and not exists (select 1 from public.user_roles where user_id = users.id)
  loop
    -- The function reads the caller from these settings, so each account is asked about in turn.
    perform set_config('request.jwt.claim.sub', account.id::text, true);
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', account.id, 'email', account.email)::text,
      true
    );

    insert into public.user_roles (user_id, email, access_level)
    values (account.id, account.email, public.current_user_access_level())
    on conflict do nothing;
  end loop;

  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end;
$$;

-- Editing has to be granted explicitly: an account without a row in user_roles may only look.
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
    ),
    'readonly'
  );
$$;

create or replace function public.get_or_create_public_schedule_share()
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  active_token uuid;
begin
  if auth.uid() is null or public.current_user_access_level() <> 'editor' then
    raise exception using errcode = '42501', message = 'share_management_forbidden';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('public.schedule_shares.active', 0));

  select token into active_token
  from public.schedule_shares
  where revoked_at is null
  limit 1;

  if active_token is null then
    insert into public.schedule_shares (created_by)
    values (auth.uid())
    returning token into active_token;
  end if;

  return active_token;
end;
$$;

create or replace function public.rotate_public_schedule_share()
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  next_token uuid;
begin
  if auth.uid() is null or public.current_user_access_level() <> 'editor' then
    raise exception using errcode = '42501', message = 'share_management_forbidden';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('public.schedule_shares.active', 0));

  update public.schedule_shares
  set revoked_at = now()
  where revoked_at is null;

  insert into public.schedule_shares (created_by)
  values (auth.uid())
  returning token into next_token;

  return next_token;
end;
$$;

create or replace function public.get_public_schedule_week(
  p_token uuid,
  p_week_start date
)
returns table (
  student_label text,
  subject text,
  lesson_date date,
  lesson_time time,
  duration_minutes smallint
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if p_token is null
    or not exists (
      select 1
      from public.schedule_shares
      where token = p_token and revoked_at is null
    )
  then
    raise exception using errcode = 'P0001', message = 'public_schedule_unavailable';
  end if;

  -- Checked after the token so an unknown link never reveals week validity, and
  -- reported separately so a stale week is not mistaken for a revoked link.
  if p_week_start is null
    or extract(isodow from p_week_start) <> 1
    or p_week_start < date_trunc('week', current_date)::date
  then
    raise exception using errcode = 'P0001', message = 'public_schedule_week_out_of_range';
  end if;

  return query
  select
    lesson.student as student_label,
    lesson.subject,
    lesson.lesson_date,
    lesson.lesson_time,
    lesson.duration_minutes
  from public.lessons as lesson
  where lesson.lesson_date between p_week_start and p_week_start + 6
  order by lesson.lesson_date, lesson.lesson_time;
end;
$$;

-- Makes the stored schedule equal to a copy in one transaction, so a failure changes nothing. Rows that
-- differ are deleted and added again instead of being updated: lessons that exchange their hours would
-- overlap halfway through. Row level security applies, because the function runs with the caller's rights.
create or replace function public.restore_schedule(p_students jsonb, p_lessons jsonb)
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if public.current_user_access_level() <> 'editor' then
    raise exception using errcode = '42501', message = 'restore_forbidden';
  end if;

  -- Without this a missing list would mean "delete everything".
  if jsonb_typeof(p_students) is distinct from 'array' or jsonb_typeof(p_lessons) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'restore_invalid_copy';
  end if;

  -- The same key as in validate_lesson_interval: nobody adds a lesson while the old ones are replaced.
  perform pg_advisory_xact_lock(hashtextextended('public.lessons.interval_validation', 0));
  -- A copy comes back as it was. Lessons saved before the rules of validate_lesson_interval existed
  -- must not make it useless. The setting lasts until the end of the transaction at most.
  perform set_config('golden_schedule.is_restoring', 'on', true);

  delete from public.lessons as stored
  where not exists (
    select 1
    from jsonb_to_recordset(p_lessons) as kept (
      id uuid, student text, subject text, lesson_date date, lesson_time time, duration_minutes smallint,
      base_price_kopecks integer, note text, topic text, homework text, is_held boolean, is_paid boolean
    )
    where kept.id = stored.id
      and (kept.student, kept.subject, kept.lesson_date, kept.lesson_time, kept.duration_minutes,
        kept.base_price_kopecks, kept.note, kept.topic, kept.homework, kept.is_held, kept.is_paid)
      = (stored.student, stored.subject, stored.lesson_date, stored.lesson_time, stored.duration_minutes,
        stored.base_price_kopecks, stored.note, stored.topic, stored.homework, stored.is_held, stored.is_paid)
  );

  insert into public.lessons (
    id, student, subject, lesson_date, lesson_time, duration_minutes,
    base_price_kopecks, note, topic, homework, is_held, is_paid
  )
  select
    id, student, subject, lesson_date, lesson_time, duration_minutes,
    base_price_kopecks, note, topic, homework, is_held, is_paid
  from jsonb_to_recordset(p_lessons) as restored (
    id uuid, student text, subject text, lesson_date date, lesson_time time, duration_minutes smallint,
    base_price_kopecks integer, note text, topic text, homework text, is_held boolean, is_paid boolean
  )
  where not exists (select 1 from public.lessons as stored where stored.id = restored.id);
  perform set_config('golden_schedule.is_restoring', 'off', true);

  delete from public.students as stored
  where not exists (
    select 1
    from jsonb_to_recordset(p_students) as kept (
      id uuid, first_name text, last_name text, subject text, price_per_lesson integer
    )
    where kept.id = stored.id
      and (kept.first_name, kept.last_name, kept.subject, kept.price_per_lesson)
      = (stored.first_name, stored.last_name, stored.subject, stored.price_per_lesson)
  );

  insert into public.students (id, first_name, last_name, subject, price_per_lesson)
  select id, first_name, last_name, subject, price_per_lesson
  from jsonb_to_recordset(p_students) as restored (
    id uuid, first_name text, last_name text, subject text, price_per_lesson integer
  )
  where not exists (select 1 from public.students as stored where stored.id = restored.id);
end;
$$;

-- Sample students for a new project. They are added only to an empty table, so running the script again
-- does not bring back a deleted student while at least one other is left.
insert into public.students (first_name, last_name, subject)
select first_name, last_name, subject
from (values
  ('Ярослав', '', 'english'),
  ('Маша', '', 'english'),
  ('Даша', '', 'english'),
  ('Артём', '', 'physics'),
  ('Катя', '1', 'physics'),
  ('Катя', '2', 'physics'),
  ('Миша', '', 'physics'),
  ('Соня', '', 'physics')
) as sample (first_name, last_name, subject)
where not exists (select 1 from public.students);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.validate_lesson_interval()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  lesson_start timestamp;
  lesson_end timestamp;
begin
  if current_setting('golden_schedule.is_restoring', true) = 'on' then
    return new;
  end if;

  -- A single key gives every row in concurrent multi-row writes the same lock order.
  perform pg_advisory_xact_lock(
    hashtextextended('public.lessons.interval_validation', 0)
  );

  lesson_start := new.lesson_date + new.lesson_time;
  lesson_end := lesson_start + make_interval(mins => new.duration_minutes);

  if lesson_end > new.lesson_date + time '21:00' then
    raise exception using errcode = 'P0001', message = 'lesson_out_of_bounds';
  end if;

  if exists (
    select 1
    from public.lessons as existing
    where existing.lesson_date = new.lesson_date
      and existing.id <> new.id
      and lesson_start < existing.lesson_date + existing.lesson_time
        + make_interval(mins => existing.duration_minutes)
      and existing.lesson_date + existing.lesson_time < lesson_end
  ) then
    raise exception using errcode = '23P01', message = 'lesson_time_conflict';
  end if;

  return new;
end;
$$;

drop trigger if exists lessons_set_updated_at on public.lessons;
drop trigger if exists lessons_validate_interval on public.lessons;
drop trigger if exists students_set_updated_at on public.students;
drop trigger if exists user_roles_set_updated_at on public.user_roles;

create trigger lessons_set_updated_at
before update on public.lessons
for each row
execute function public.set_updated_at();

create trigger lessons_validate_interval
before insert or update of lesson_date, lesson_time, duration_minutes
on public.lessons
for each row
execute function public.validate_lesson_interval();

create trigger students_set_updated_at
before update on public.students
for each row
execute function public.set_updated_at();

create trigger user_roles_set_updated_at
before update on public.user_roles
for each row
execute function public.set_updated_at();

alter table public.lessons enable row level security;
alter table public.students enable row level security;
alter table public.user_roles enable row level security;

drop policy if exists "Public can read lessons" on public.lessons;
drop policy if exists "Public can create lessons" on public.lessons;
drop policy if exists "Public can update lessons" on public.lessons;
drop policy if exists "Public can delete lessons" on public.lessons;
drop policy if exists "Authenticated can read lessons" on public.lessons;
drop policy if exists "Authenticated can create lessons" on public.lessons;
drop policy if exists "Authenticated can update lessons" on public.lessons;
drop policy if exists "Authenticated can delete lessons" on public.lessons;
drop policy if exists "Authenticated editors can create lessons" on public.lessons;
drop policy if exists "Authenticated editors can update lessons" on public.lessons;
drop policy if exists "Authenticated editors can delete lessons" on public.lessons;
drop policy if exists "Public can read students" on public.students;
drop policy if exists "Public can create students" on public.students;
drop policy if exists "Public can update students" on public.students;
drop policy if exists "Public can delete students" on public.students;
drop policy if exists "Authenticated can read students" on public.students;
drop policy if exists "Authenticated can create students" on public.students;
drop policy if exists "Authenticated can update students" on public.students;
drop policy if exists "Authenticated can delete students" on public.students;
drop policy if exists "Authenticated editors can create students" on public.students;
drop policy if exists "Authenticated editors can update students" on public.students;
drop policy if exists "Authenticated editors can delete students" on public.students;
drop policy if exists "Authenticated can read own role" on public.user_roles;

create policy "Authenticated can read own role"
on public.user_roles
for select
to authenticated
using (user_id = auth.uid());

create policy "Authenticated can read lessons"
on public.lessons
for select
to authenticated
using (true);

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

create policy "Authenticated can read students"
on public.students
for select
to authenticated
using (true);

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

revoke select, insert, update, delete on public.lessons from anon;
revoke select, insert, update, delete on public.students from anon;
revoke select, insert, update, delete on public.user_roles from anon;
revoke execute on function public.current_user_access_level() from public;
revoke execute on function public.current_user_access_level() from anon;
revoke usage on schema public from anon;

grant usage on schema public to authenticated;
grant usage on schema public to anon;
grant select, insert, update, delete on public.lessons to authenticated;
grant select, insert, update, delete on public.students to authenticated;
grant select on public.user_roles to authenticated;
grant execute on function public.current_user_access_level() to authenticated;
revoke execute on function public.get_or_create_public_schedule_share() from public;
revoke execute on function public.rotate_public_schedule_share() from public;
revoke execute on function public.get_public_schedule_week(uuid, date) from public;
revoke execute on function public.restore_schedule(jsonb, jsonb) from public;
revoke execute on function public.restore_schedule(jsonb, jsonb) from anon;

grant execute on function public.get_or_create_public_schedule_share() to authenticated;
grant execute on function public.rotate_public_schedule_share() to authenticated;
grant execute on function public.restore_schedule(jsonb, jsonb) to authenticated;
grant execute on function public.get_public_schedule_week(uuid, date) to anon, authenticated;
