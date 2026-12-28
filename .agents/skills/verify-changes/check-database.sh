#!/usr/bin/env bash
# Runs supabase/schema.sql twice on a temporary PostgreSQL and checks roles, policies, sample data and
# restoring from a backup.
set -euo pipefail
export MSYS_NO_PATHCONV=1

cd "$(dirname "$0")/../../.."
container="golden-schedule-db-check-$$"
trap 'docker rm -f "$container" >/dev/null 2>&1 || true' EXIT

docker run -d --rm --name "$container" --network none -e POSTGRES_PASSWORD=local postgres:17-alpine >/dev/null
# The server restarts once while it prepares the database; only the final one listens on TCP.
for _ in $(seq 60); do
  docker exec "$container" pg_isready -q -h 127.0.0.1 -U postgres && break
  sleep 0.5
done

run_sql() {
  docker exec -i "$container" psql -U postgres -h 127.0.0.1 -X -q -At -v ON_ERROR_STOP=1 -v VERBOSITY=terse "$@"
}

run_schema() {
  run_sql < supabase/schema.sql 2>/dev/null || { echo "FAILED: supabase/schema.sql stops with an error"; exit 1; }
}

expect() {
  local name="$1" expected="$2" actual="$3"
  if [ "$actual" != "$expected" ]; then
    echo "FAILED: $name: expected '$expected', got '$actual'"
    exit 1
  fi
  echo "ok: $name"
}

# Runs a query with the rights of an account and prints the last line of the answer or of the error.
as_user() {
  local email="$1" query="$2"
  run_sql 2>&1 <<SQL | tail -1 || true
begin;
select set_config('request.jwt.claims', json_build_object('sub', id, 'email', email)::text, true)
from auth.users where email = '$email' \g /dev/null
set local role authenticated;
$query
rollback;
SQL
}

# The part of Supabase that the schema relies on.
run_sql <<'SQL'
create role anon nologin;
create role authenticated nologin;
create schema auth;
grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key default gen_random_uuid(), email text);
create function auth.uid() returns uuid language sql stable as $$
  select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$$;
SQL

run_schema
expect "a new project gets sample students" 8 "$(run_sql -c 'select count(*) from public.students')"

run_sql <<'SQL'
insert into auth.users (email) values ('editor@example.com'), ('reader@example.com'), ('stranger@example.com');
insert into public.user_roles (user_id, email, access_level)
select id, email, 'editor' from auth.users where email = 'editor@example.com';
insert into public.user_roles (user_id, email, access_level)
select id, email, 'readonly' from auth.users where email = 'reader@example.com';
delete from public.students where first_name = 'Соня';
insert into public.lessons (student, subject, lesson_date, lesson_time, note)
values ('Маша', 'english', date_trunc('week', current_date)::date, '10:00', 'private note');
SQL

run_schema
expect "a deleted student stays deleted" 7 "$(run_sql -c 'select count(*) from public.students')"
expect "the editor stays an editor" editor "$(run_sql -c "select access_level from public.user_roles where email = 'editor@example.com'")"
expect "the reader stays a reader" readonly "$(run_sql -c "select access_level from public.user_roles where email = 'reader@example.com'")"

delete_lessons='with deleted as (delete from public.lessons returning 1) select count(*) from deleted;'
expect "the editor can delete lessons" 1 "$(as_user editor@example.com "$delete_lessons")"
for email in reader@example.com stranger@example.com; do
  expect "$email cannot delete lessons" 0 "$(as_user "$email" "$delete_lessons")"
  expect "$email cannot add lessons" \
    'ERROR:  new row violates row-level security policy for table "lessons"' \
    "$(as_user "$email" "insert into public.lessons (student, subject, lesson_date, lesson_time) values ('x', 'english', '2030-01-01', '10:00');")"
done

overlapping="insert into public.lessons (student, subject, lesson_date, lesson_time) values ('x', 'english', date_trunc('week', current_date)::date, '10:30');"
case "$(as_user editor@example.com "$overlapping" ; run_sql -c "$overlapping" 2>&1 || true)" in
  *lesson_time_conflict*) echo "ok: overlapping lessons are rejected" ;;
  *) echo "FAILED: overlapping lessons are accepted"; exit 1 ;;
esac

token="$(as_user editor@example.com 'select public.get_or_create_public_schedule_share();')"
case "$token" in
  ????????-????-????-????-????????????) echo "ok: the editor can create a public link" ;;
  *) echo "FAILED: no public link: $token"; exit 1 ;;
esac
run_sql -c "insert into public.schedule_shares (token, created_by) select '123e4567-e89b-42d3-a456-426614174000', id from auth.users where email = 'editor@example.com'"
public_week="$(run_sql -c "set role anon" -c "select row_to_json(week) from public.get_public_schedule_week('123e4567-e89b-42d3-a456-426614174000', date_trunc('week', current_date)::date) as week")"
case "$public_week" in
  *price*|*note*|*held*|*paid*|*topic*|*homework*|*'"id"'*) echo "FAILED: the public week shows private fields: $public_week"; exit 1 ;;
  *student_label*) echo "ok: the public week shows no private fields" ;;
  *) echo "FAILED: the public week is empty: $public_week"; exit 1 ;;
esac
expect "a visitor cannot read lessons directly" 'ERROR:  permission denied for table lessons' \
  "$(run_sql -c "set role anon" -c "select count(*) from public.lessons" 2>&1 | tail -1 || true)"

case "$(as_user editor@example.com "insert into public.students (first_name, subject, price_per_lesson) values ('x', 'english', -1);")" in
  *students_price_per_lesson_check*) echo "ok: a negative price of a student is rejected" ;;
  *) echo "FAILED: a negative price of a student is accepted"; exit 1 ;;
esac

# Restoring: two lessons swap their hours, which overlaps halfway through, one lesson and one student
# return, and everything that is not in the copy goes away.
run_sql <<'SQL'
delete from public.lessons;
insert into public.lessons (id, student, subject, lesson_date, lesson_time) values
  ('00000000-0000-4000-8000-000000000001', 'Маша', 'english', '2030-01-07', '10:00'),
  ('00000000-0000-4000-8000-000000000002', 'Миша', 'physics', '2030-01-07', '11:00'),
  ('00000000-0000-4000-8000-000000000003', 'Лишний', 'physics', '2030-01-07', '12:00');
SQL
backup_lesson() {
  printf '{"id":"00000000-0000-4000-8000-00000000000%s","student":"%s","subject":"english","lesson_date":"2030-01-07","lesson_time":"%s","duration_minutes":60,"base_price_kopecks":50000,"note":"","topic":"Времена","homework":"","is_held":true,"is_paid":false}' "$@"
}
students='[{"id":"00000000-0000-4000-8000-000000000011","first_name":"Соня","last_name":"","subject":"physics","price_per_lesson":500}]'
restored="[$(backup_lesson 1 Маша 11:00),$(backup_lesson 2 Миша 10:00),$(backup_lesson 4 Соня 13:00)]"
# Lessons of the times before the rules: they overlap, and one ends after 21:00.
old_copy="[$(backup_lesson 1 Маша 20:30),$(backup_lesson 2 Миша 20:00)]"
repeated_copy="[$(backup_lesson 1 Маша 11:00),$(backup_lesson 5 Миша 12:00),$(backup_lesson 5 Миша 13:00)]"
stored_schedule="select string_agg(student || ' ' || to_char(lesson_time, 'HH24:MI') || ' ' || is_held, ', ' order by lesson_time)
  || ' / ' || (select string_agg(first_name || ' ' || price_per_lesson, ', ') from public.students) from public.lessons;"

expect "the editor restores the schedule from a copy" \
  "Миша 10:00 true, Маша 11:00 true, Соня 13:00 true / Соня 500" \
  "$(as_user editor@example.com "select public.restore_schedule('$students', '$restored'); $stored_schedule")"
expect "a copy with lessons that break today's rules is restored" "Миша 20:00 true, Маша 20:30 true / Соня 500" \
  "$(as_user editor@example.com "select public.restore_schedule('$students', '$old_copy'); $stored_schedule")"
expect "the rules work again right after restoring" 'ERROR:  lesson_time_conflict' \
  "$(as_user editor@example.com "select public.restore_schedule('$students', '$restored'); insert into public.lessons (student, subject, lesson_date, lesson_time) values ('x', 'english', '2030-01-07', '10:30');")"
expect "the reader cannot restore" 'ERROR:  restore_forbidden' \
  "$(as_user reader@example.com "select public.restore_schedule('$students', '$restored');")"
expect "a visitor cannot restore" 'ERROR:  permission denied for function restore_schedule' \
  "$(run_sql -c "set role anon" -c "select public.restore_schedule('$students', '$restored')" 2>&1 | tail -1 || true)"
before="$(run_sql -c "$stored_schedule")"
for copy in "$repeated_copy" null; do
  run_sql >/dev/null 2>&1 <<SQL || true
select set_config('request.jwt.claims', json_build_object('sub', id)::text, false)
from auth.users where email = 'editor@example.com';
set role authenticated;
select public.restore_schedule('$students', '$copy');
SQL
  expect "a copy that cannot be restored changes nothing" "$before" "$(run_sql -c "$stored_schedule")"
done

echo "All database checks passed."
