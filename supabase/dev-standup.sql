-- The daily dev standup (developer panel, phase 2, /app/dev in hushwork-app). Two tables, one person each:
--   dev_standup        the person's standup settings: on or off, the hour (their own time) and whether a copy is emailed to them. One row each.
--                      next_at is when the clock makes the next one (weekdays only); only the server writes it.
--   dev_standup_notes  the notes made, newest first (the panel shows the latest and a short history; the server keeps the last 30).
--
-- STATUS: written, NOT applied yet. The owner pastes it into Supabase (Dashboard > SQL Editor > New query > paste > Run), after dev-panel.sql.
--
-- Row Level Security: a signed-in person can see and change only their OWN rows. The clock (all-access key) reads the due rows, claims each one by
-- moving next_at, and writes the note for that person. Deleting the account deletes both (on delete cascade).

create table public.dev_standup (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  enabled boolean not null default true,
  hour integer not null default 9,                       -- local hour, 6 to 11
  tz_offset integer not null default 0,                  -- minutes east of UTC, as the browser said
  email boolean not null default false,                  -- also email a copy (the person turned this on)
  next_at timestamptz,
  created_at timestamptz not null default now(),

  constraint dev_standup_hour check (hour between 6 and 11),
  constraint dev_standup_offset check (tz_offset between -840 and 840),
  constraint dev_standup_one unique (user_id)
);

create index dev_standup_due_idx on public.dev_standup (next_at) where enabled;

alter table public.dev_standup enable row level security;

revoke all on public.dev_standup from anon;
revoke all on public.dev_standup from authenticated;
grant select, delete on public.dev_standup to authenticated;
grant insert (enabled, hour, tz_offset, email, next_at) on public.dev_standup to authenticated;
grant update (enabled, hour, tz_offset, email, next_at) on public.dev_standup to authenticated;

create policy "owner can read own standup" on public.dev_standup for select to authenticated using ((select auth.uid()) = user_id);
create policy "owner can add own standup" on public.dev_standup for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "owner can change own standup" on public.dev_standup for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "owner can remove own standup" on public.dev_standup for delete to authenticated using ((select auth.uid()) = user_id);


create table public.dev_standup_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  headline text not null default '',
  note text not null,
  counts jsonb not null default '{}'::jsonb,              -- { commits, pulls, failing, linear }
  source text not null default 'button',                  -- button | clock
  created_at timestamptz not null default now(),

  constraint dev_standup_notes_sizes check (char_length(headline) <= 300 and char_length(note) <= 6000 and pg_column_size(counts) <= 1000),
  constraint dev_standup_notes_source check (source in ('button', 'clock'))
);

create index dev_standup_notes_user_idx on public.dev_standup_notes (user_id, created_at desc);

alter table public.dev_standup_notes enable row level security;

revoke all on public.dev_standup_notes from anon;
revoke all on public.dev_standup_notes from authenticated;
grant select, delete on public.dev_standup_notes to authenticated;
grant insert (headline, note, counts, source) on public.dev_standup_notes to authenticated;

create policy "owner can read own standup notes" on public.dev_standup_notes for select to authenticated using ((select auth.uid()) = user_id);
create policy "owner can add own standup notes" on public.dev_standup_notes for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "owner can remove own standup notes" on public.dev_standup_notes for delete to authenticated using ((select auth.uid()) = user_id);
