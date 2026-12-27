-- GET PAID (lib/get-paid.js, lib/get-paid-core.js, the /app/get-paid page). Paste this whole file into Supabase > SQL Editor > Run. Run it once.
--
--   invoices            what a client owes the person: who, how much, when it was due, and whether it is open, paused or paid.
--   invoice_reminders   every reminder email that was started, with its exact words and how it ended (pending | done | failed).
--
-- SAFETY RULES (see DECISIONS.md D-062):
--   * Nothing here sends anything. A reminder leaves only when the person presses Approve and send, to the address they typed on the invoice.
--   * NEVER TWICE: the unique index invoice_reminders_once allows one pending-or-done row per invoice and stage. The app adds the row BEFORE it
--     asks Gmail, so a double click, two tabs or two servers cannot both send the same reminder. A failed one may be tried again.
--   * A reminder can be added only to the person's own invoice, and only while that invoice is open (not paid, not paused).
--   * Once a reminder is done or failed it cannot be changed, and what was sent cannot be rewritten.
--   * Row Level Security: only signed-in people, only their own rows. Deleting the account deletes both.

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  client_name text not null,
  client_email text not null,
  number text not null default '',            -- the invoice number, if there is one
  amount numeric(14,2) not null,
  currency text not null,                     -- three capital letters, for example INR
  due_on date not null,
  from_name text not null,                    -- how the person signs the reminder
  pay_how text not null default '',           -- short payment instructions, copied into the reminder
  status text not null default 'open',        -- open | paused | paid
  paid_on date,
  replied_at timestamptz,                     -- the newest email found from this client after a reminder
  reply_seen_at timestamptz,                  -- the person has read replies up to this moment, and reminders may go on
  created_at timestamptz not null default now(),

  constraint invoices_client_name check (char_length(client_name) between 1 and 80),
  constraint invoices_client_email check (char_length(client_email) between 5 and 254 and client_email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
  constraint invoices_number check (char_length(number) <= 40),
  constraint invoices_amount check (amount > 0),
  constraint invoices_currency check (currency ~ '^[A-Z]{3}$'),
  constraint invoices_due_on check (due_on between date '2000-01-01' and date '2100-12-31'),
  constraint invoices_from_name check (char_length(from_name) between 1 and 80),
  constraint invoices_pay_how check (char_length(pay_how) <= 500),
  constraint invoices_status check (status in ('open', 'paused', 'paid')),
  constraint invoices_paid_has_a_day check ((status = 'paid') = (paid_on is not null))
);

create index invoices_user_created_idx on public.invoices (user_id, created_at desc);

create table public.invoice_reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  stage smallint not null,                    -- 1 to 4: 1, 7, 14 and 30 days late
  status text not null default 'pending',     -- pending (started, end not seen) | done (sent) | failed (not sent)
  recipient text not null,
  subject text not null,
  body text not null,
  outcome text not null default '',           -- one short sentence of Hushwork's own about how it ended
  created_at timestamptz not null default now(),

  constraint invoice_reminders_stage check (stage between 1 and 4),
  constraint invoice_reminders_status check (status in ('pending', 'done', 'failed')),
  constraint invoice_reminders_recipient check (char_length(recipient) between 5 and 254),
  constraint invoice_reminders_subject check (char_length(subject) between 1 and 200),
  constraint invoice_reminders_body check (char_length(body) between 1 and 4000),
  constraint invoice_reminders_outcome check (char_length(outcome) <= 400)
);

create unique index invoice_reminders_once on public.invoice_reminders (invoice_id, stage) where status in ('pending', 'done');
create index invoice_reminders_user_created_idx on public.invoice_reminders (user_id, created_at desc);

alter table public.invoices enable row level security;
alter table public.invoice_reminders enable row level security;

revoke all on public.invoices from anon;
revoke all on public.invoices from authenticated;
revoke all on public.invoice_reminders from anon;
revoke all on public.invoice_reminders from authenticated;

grant select, delete on public.invoices to authenticated;
grant insert (client_name, client_email, number, amount, currency, due_on, from_name, pay_how) on public.invoices to authenticated;
grant update (client_name, client_email, number, amount, currency, due_on, from_name, pay_how, status, paid_on, replied_at, reply_seen_at) on public.invoices to authenticated;

grant select on public.invoice_reminders to authenticated;
grant insert (invoice_id, stage, recipient, subject, body) on public.invoice_reminders to authenticated;
grant update (status, outcome) on public.invoice_reminders to authenticated;

create policy "people read their own invoices" on public.invoices for select to authenticated using ((select auth.uid()) = user_id);
create policy "people add their own invoices" on public.invoices for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "people change their own invoices" on public.invoices for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "people delete their own invoices" on public.invoices for delete to authenticated using ((select auth.uid()) = user_id);

create policy "people read their own reminders" on public.invoice_reminders for select to authenticated using ((select auth.uid()) = user_id);
create policy "people start reminders on their own open invoices" on public.invoice_reminders for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.invoices i where i.id = invoice_id and i.user_id = (select auth.uid()) and i.status = 'open')
  );
create policy "people settle their own reminders" on public.invoice_reminders for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- The caps are TRIGGERS, not policies: a policy that looks inside its own table makes Postgres stop with "infinite recursion detected in policy" (42P17).
create function public.invoices_cap() returns trigger language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.invoices t where t.user_id = new.user_id) >= 200 then
    raise exception 'at most 200 invoices per person' using errcode = '54000';
  end if;
  return new;
end;
$$;
create trigger invoices_cap before insert on public.invoices for each row execute function public.invoices_cap();

create function public.invoice_reminders_cap() returns trigger language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.invoice_reminders t where t.invoice_id = new.invoice_id) >= 40 then
    raise exception 'at most 40 reminder tries per invoice' using errcode = '54000';
  end if;
  return new;
end;
$$;
create trigger invoice_reminders_cap before insert on public.invoice_reminders for each row execute function public.invoice_reminders_cap();

-- Sent is sent: only a pending reminder can still change.
create function public.invoice_reminders_settled() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.status <> 'pending' then
    raise exception 'this reminder is already settled' using errcode = '55000';
  end if;
  return new;
end;
$$;
create trigger invoice_reminders_settled before update on public.invoice_reminders for each row execute function public.invoice_reminders_settled();

-- ROLLBACK (removes every invoice and reminder; only run it on purpose):
--   drop table public.invoice_reminders; drop table public.invoices;
--   drop function public.invoices_cap(); drop function public.invoice_reminders_cap(); drop function public.invoice_reminders_settled();
