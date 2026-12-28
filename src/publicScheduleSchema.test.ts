import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Git on Windows can check the file out with other line endings.
const schema = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function functionDefinition(name: string) {
  return schema.match(
    new RegExp(`create or replace function public\\.${name}[\\s\\S]*?\\$\\$;`),
  )?.[0] ?? '';
}

describe('public schedule SQL contract', () => {
  it('indexes lessons by date, which every write and every public request searches by', () => {
    expect(schema).toMatch(/create index if not exists lessons_date_time\s+on public\.lessons \(lesson_date, lesson_time\);/);
  });

  it('keeps the share table private and enforces one active token', () => {
    expect(schema).toMatch(/create table if not exists public\.schedule_shares\s*\([\s\S]*token uuid primary key default gen_random_uuid\(\)[\s\S]*revoked_at timestamptz/s);
    expect(schema).toMatch(/create unique index if not exists schedule_shares_one_active[\s\S]*where revoked_at is null;/s);
    expect(schema).toMatch(/alter table public\.schedule_shares enable row level security;/);
    expect(schema).toMatch(/revoke all on public\.schedule_shares from anon, authenticated;/);
  });

  it('exposes the exact sanitized public week return and select lists', () => {
    const publicFunction = functionDefinition('get_public_schedule_week');

    expect(publicFunction).toMatch(/returns table \(\s*student_label text,\s*subject text,\s*lesson_date date,\s*lesson_time time,\s*duration_minutes smallint\s*\)/);
    expect(publicFunction).toMatch(/return query\s+select\s+lesson\.student as student_label,\s+lesson\.subject,\s+lesson\.lesson_date,\s+lesson\.lesson_time,\s+lesson\.duration_minutes\s+from public\.lessons as lesson/s);
    expect(publicFunction).not.toMatch(/\bselect\s+\*|\blesson\.\*/);
    expect(publicFunction).not.toContain('base_price_kopecks');
    expect(publicFunction).not.toContain('note');
    expect(publicFunction).not.toContain('price_per_lesson');
    expect(publicFunction).not.toContain('lesson_id');
    expect(publicFunction).not.toContain('lesson.id');
  });

  it('requires an active token and a current-or-future Monday', () => {
    const publicFunction = functionDefinition('get_public_schedule_week');

    expect(publicFunction).toContain('p_token is null');
    expect(publicFunction).toMatch(/from public\.schedule_shares\s+where token = p_token and revoked_at is null/s);
    expect(publicFunction).toContain('p_week_start is null');
    expect(publicFunction).toContain('extract(isodow from p_week_start) <> 1');
    expect(publicFunction).toContain("p_week_start < date_trunc('week', current_date)::date");
    expect(publicFunction).toContain("message = 'public_schedule_unavailable'");
  });

  it('allows only editors to create or rotate a share token', () => {
    for (const name of [
      'get_or_create_public_schedule_share',
      'rotate_public_schedule_share',
    ]) {
      const managementFunction = functionDefinition(name);

      expect(managementFunction).toContain("if auth.uid() is null or public.current_user_access_level() <> 'editor' then");
      expect(managementFunction).toContain("message = 'share_management_forbidden'");
    }
  });

  it('serializes share management with the same advisory lock', () => {
    const getOrCreateFunction = functionDefinition('get_or_create_public_schedule_share');
    const rotateFunction = functionDefinition('rotate_public_schedule_share');
    const lock = "pg_advisory_xact_lock(hashtextextended('public.schedule_shares.active', 0))";

    expect(getOrCreateFunction).toContain(lock);
    expect(rotateFunction).toContain(lock);
  });

  it('revokes the active token before rotating to a replacement', () => {
    const rotateFunction = functionDefinition('rotate_public_schedule_share');
    const revokeIndex = rotateFunction.indexOf('update public.schedule_shares');
    const insertIndex = rotateFunction.indexOf('insert into public.schedule_shares');

    expect(revokeIndex).toBeGreaterThanOrEqual(0);
    expect(insertIndex).toBeGreaterThan(revokeIndex);
    expect(rotateFunction).toMatch(/update public\.schedule_shares\s+set revoked_at = now\(\)\s+where revoked_at is null;/s);
  });

  it('grants only the intended function entry points', () => {
    expect(schema).toMatch(/revoke execute on function public\.get_or_create_public_schedule_share\(\) from public;/);
    expect(schema).toMatch(/revoke execute on function public\.rotate_public_schedule_share\(\) from public;/);
    expect(schema).toMatch(/revoke execute on function public\.get_public_schedule_week\(uuid, date\) from public;/);
    expect(schema).toMatch(/grant execute on function public\.get_public_schedule_week\(uuid, date\) to anon, authenticated;/);
    expect(schema).toMatch(/grant execute on function public\.get_or_create_public_schedule_share\(\) to authenticated;/);
    expect(schema).toMatch(/grant execute on function public\.rotate_public_schedule_share\(\) to authenticated;/);
  });

  it('lets anon reach only the public RPC, not direct tables', () => {
    expect(schema).toMatch(/grant usage on schema public to anon;/);
    expect(schema).toMatch(/revoke select, insert, update, delete on public\.lessons from anon;/);
    expect(schema).toMatch(/revoke select, insert, update, delete on public\.students from anon;/);
    expect(schema).toMatch(/revoke select, insert, update, delete on public\.user_roles from anon;/);
    expect(schema).toMatch(/revoke all on public\.schedule_shares from anon, authenticated;/);
  });

  it('seeds students only into an empty table so a rerun cannot restore deleted ones', () => {
    const seed = schema.match(/insert into public\.students \(first_name[\s\S]*?;/)?.[0] ?? '';

    expect(seed).toMatch(/where not exists \(select 1 from public\.students\)/);
  });

  it('gives accounts without an assigned role no editing rights', () => {
    const accessFunction = functionDefinition('current_user_access_level');

    expect(accessFunction).toContain("'readonly'\n  );");
    expect(accessFunction).not.toContain("'editor'");
  });

  it('keeps personal emails out of the public repository', () => {
    expect(schema).not.toMatch(/[\w.+-]+@[\w-]+\.\w+/);
  });

  it('reports an out-of-range week separately from a dead link', () => {
    const publicFunction = functionDefinition('get_public_schedule_week');
    const tokenRejectionIndex = publicFunction.indexOf("message = 'public_schedule_unavailable'");
    const weekRejectionIndex = publicFunction.indexOf("message = 'public_schedule_week_out_of_range'");

    expect(tokenRejectionIndex).toBeGreaterThanOrEqual(0);
    expect(weekRejectionIndex).toBeGreaterThan(tokenRejectionIndex);
    expect(publicFunction.indexOf('p_week_start is null')).toBeGreaterThan(tokenRejectionIndex);
  });
});
