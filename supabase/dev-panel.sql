-- The developer panel (/app/dev in hushwork-app). Three tables, one person each:
--   dev_keys   the person's own service keys (Linear, Sentry, Vercel) for the later phases, SCRAMBLED (AES-256-GCM, lib/connections/crypto.js with
--              CONNECTIONS_KEY) before they arrive here; only the last 4 characters are kept in plain text, to tell keys apart. One per service.
--   dev_repos  the GitHub repositories the PR helper watches ("owner/name"), at most 10.
--   dev_log    what the panel posted for the person (a review comment, a draft release), with its GitHub address.
--
-- STATUS: written, NOT applied yet. The owner pastes it into Supabase (Dashboard > SQL Editor > New query > paste > Run). Until then the panel says
-- one setup step is missing and saves nothing.
--
-- Row Level Security: a signed-in person can see, add and remove only their OWN rows. Deleting the account deletes them (on delete cascade).

create table public.dev_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  service text not null,
  key_enc text not null,                                  -- the scrambled key; the plain key is never stored
  last4 text not null,
  created_at timestamptz not null default now(),

  constraint dev_keys_service check (service in ('linear', 'sentry', 'vercel')),
  constraint dev_keys_size check (char_length(key_enc) <= 2000),
  constraint dev_keys_last4 check (char_length(last4) between 1 and 4),
  constraint dev_keys_one_per_service unique (user_id, service)
);

alter table public.dev_keys enable row level security;

revoke all on public.dev_keys from anon;
revoke all on public.dev_keys from authenticated;
grant select, delete on public.dev_keys to authenticated;
grant insert (service, key_enc, last4) on public.dev_keys to authenticated;

create policy "owner can read own dev keys" on public.dev_keys for select to authenticated using ((select auth.uid()) = user_id);
create policy "owner can add own dev keys" on public.dev_keys for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "owner can delete own dev keys" on public.dev_keys for delete to authenticated using ((select auth.uid()) = user_id);


create table public.dev_repos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  repo text not null,
  created_at timestamptz not null default now(),

  constraint dev_repos_shape check (repo ~ '^[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9._-]{1,100}$'),
  constraint dev_repos_once unique (user_id, repo)
);

alter table public.dev_repos enable row level security;

revoke all on public.dev_repos from anon;
revoke all on public.dev_repos from authenticated;
grant select, delete on public.dev_repos to authenticated;
grant insert (repo) on public.dev_repos to authenticated;

create policy "owner can read own dev repos" on public.dev_repos for select to authenticated using ((select auth.uid()) = user_id);
create policy "owner can add own dev repos" on public.dev_repos for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "owner can delete own dev repos" on public.dev_repos for delete to authenticated using ((select auth.uid()) = user_id);

-- At most 10 repositories per person: a trigger, because a policy must not look inside its own table.
create or replace function public.dev_repos_cap() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.dev_repos t where t.user_id = new.user_id) >= 10 then
    raise exception 'dev_repos_cap' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function public.dev_repos_cap() from public, anon, authenticated;
create trigger dev_repos_cap before insert on public.dev_repos for each row execute function public.dev_repos_cap();


create table public.dev_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null,                                     -- review | release
  repo text not null,
  ref text not null default '',                           -- the pull request number, or the release tag
  title text not null default '',
  url text not null default '',
  created_at timestamptz not null default now(),

  constraint dev_log_kind check (kind in ('review', 'release')),
  constraint dev_log_sizes check (char_length(repo) <= 140 and char_length(ref) <= 60 and char_length(title) <= 200 and char_length(url) <= 300),
  constraint dev_log_url check (url = '' or url ~ '^https://github\.com/')
);

create index dev_log_user_idx on public.dev_log (user_id, created_at desc);

alter table public.dev_log enable row level security;

revoke all on public.dev_log from anon;
revoke all on public.dev_log from authenticated;
grant select, delete on public.dev_log to authenticated;
grant insert (kind, repo, ref, title, url) on public.dev_log to authenticated;

create policy "owner can read own dev log" on public.dev_log for select to authenticated using ((select auth.uid()) = user_id);
create policy "owner can add to own dev log" on public.dev_log for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "owner can clear own dev log" on public.dev_log for delete to authenticated using ((select auth.uid()) = user_id);
