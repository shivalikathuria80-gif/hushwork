-- Watch alerts (developer panel, /app/dev in hushwork-app). ONE small table, one row per person: what to watch while the panel is closed and how
-- to tell them. Every 5 minutes the clock (lib/dev/alerts-run.js) reads Sentry and Vercel with the person's own saved keys and, when something new
-- goes wrong (a new kind of error or an error spike, a failed build, a page that stops loading after a deploy goes live), sends a push
-- notification and/or an email to the person THEMSELF. It only reads Sentry and Vercel.
--   seen     what the clock saw last time (so it only tells about what is new); only the server writes it.
--   recent   the last alerts sent, shown in the panel; only the server writes it.
--
-- STATUS: APPLIED to the live "hushwork" Supabase project on 2026-12-13 (with the owner's yes). Do not run it again (the table already exists).
--
-- Row Level Security: a signed-in person can see and change only their OWN row (and never seen/recent). Deleting the account deletes it.

create table public.dev_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  enabled boolean not null default true,
  sentry boolean not null default true,                  -- watch Sentry errors
  vercel boolean not null default true,                  -- watch Vercel deploys of project_id
  project_id text not null default '',
  team_id text not null default '',
  project_name text not null default '',
  paths text not null default '/',                       -- pages checked after a production deploy goes live
  push boolean not null default true,
  email boolean not null default false,
  seen jsonb not null default '{}'::jsonb,
  recent jsonb not null default '[]'::jsonb,
  next_at timestamptz,
  created_at timestamptz not null default now(),

  constraint dev_alerts_sizes check (char_length(project_id) <= 64 and char_length(team_id) <= 64 and char_length(project_name) <= 100 and char_length(paths) <= 400 and pg_column_size(seen) <= 20000 and pg_column_size(recent) <= 12000),
  constraint dev_alerts_one unique (user_id)
);

create index dev_alerts_due_idx on public.dev_alerts (next_at) where enabled;

alter table public.dev_alerts enable row level security;

revoke all on public.dev_alerts from anon;
revoke all on public.dev_alerts from authenticated;
grant select, delete on public.dev_alerts to authenticated;
grant insert (enabled, sentry, vercel, project_id, team_id, project_name, paths, push, email, next_at) on public.dev_alerts to authenticated;
grant update (enabled, sentry, vercel, project_id, team_id, project_name, paths, push, email, next_at) on public.dev_alerts to authenticated;

create policy "owner can read own alerts" on public.dev_alerts for select to authenticated using ((select auth.uid()) = user_id);
create policy "owner can add own alerts" on public.dev_alerts for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "owner can change own alerts" on public.dev_alerts for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "owner can remove own alerts" on public.dev_alerts for delete to authenticated using ((select auth.uid()) = user_id);
