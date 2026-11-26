-- Reliable Contact: settings + escalation log.
--
-- Apply by pasting this file into the Supabase SQL editor (or `supabase db push`).
-- It is safe to run more than once.
--
-- Existing tables this feature relies on (not modified): schedules,
-- schedule_times, dose_logs, medicines, profiles.

-- ---------------------------------------------------------------------------
-- Settings: one row per user
-- ---------------------------------------------------------------------------
create table if not exists public.reliable_contact_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  enabled boolean not null default false,
  contact_name text check (contact_name is null or char_length(contact_name) <= 80),
  -- E.164, e.g. +919876543210
  contact_phone text check (contact_phone is null or contact_phone ~ '^\+[1-9][0-9]{7,14}$'),
  escalation_delay_minutes integer not null default 120
    check (escalation_delay_minutes in (30, 60, 120, 180, 240, 360)),
  -- IANA time zone used to turn schedule times into instants.
  timezone text not null default 'Asia/Kolkata',
  -- Set when the user confirms their contact agreed to receive messages.
  consent_confirmed_at timestamptz,
  -- Doses scheduled before this moment are never escalated, so switching the
  -- feature on does not trigger messages for earlier, already-passed doses.
  enabled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- An enabled feature must be fully configured.
  constraint reliable_contact_enabled_requires_phone
    check (not enabled or (contact_phone is not null and consent_confirmed_at is not null))
);

alter table public.reliable_contact_settings enable row level security;

drop policy if exists "Users read own reliable contact settings" on public.reliable_contact_settings;
create policy "Users read own reliable contact settings"
  on public.reliable_contact_settings for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "Users insert own reliable contact settings" on public.reliable_contact_settings;
create policy "Users insert own reliable contact settings"
  on public.reliable_contact_settings for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "Users update own reliable contact settings" on public.reliable_contact_settings;
create policy "Users update own reliable contact settings"
  on public.reliable_contact_settings for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "Users delete own reliable contact settings" on public.reliable_contact_settings;
create policy "Users delete own reliable contact settings"
  on public.reliable_contact_settings for delete to authenticated
  using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Escalation log: one row per missed dose that was (or is being) escalated
-- ---------------------------------------------------------------------------
create table if not exists public.reliable_contact_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  schedule_id uuid not null references public.schedules (id) on delete cascade,
  medicine_id uuid references public.medicines (id) on delete set null,
  -- The dose this alert is about. Together with schedule_id this identifies a
  -- dose exactly like dose_logs does.
  scheduled_time timestamptz not null,
  escalation_deadline timestamptz not null,
  contact_phone text not null,
  -- pending   claimed by a worker, request not yet made
  -- retry     temporary failure, will be attempted again at next_attempt_at
  -- queued    accepted by TextBee (this is NOT delivery)
  -- sent      handed to the carrier by the phone
  -- delivered carrier confirmed delivery
  -- failed    permanent failure (or retries exhausted)
  -- cancelled nothing was sent: the dose was marked taken, or the feature was
  --           turned off, before the message went out
  status text not null default 'pending'
    check (status in ('pending', 'retry', 'queued', 'sent', 'delivered', 'failed', 'cancelled')),
  attempt_count integer not null default 0,
  last_attempt_at timestamptz,
  next_attempt_at timestamptz,
  -- true when the last request may have been accepted even though we got an
  -- error (timeout, 5xx). Retries check TextBee before sending again.
  ambiguous boolean not null default false,
  provider text not null default 'textbee',
  provider_message_id text,
  sent_at timestamptz,
  delivered_at timestamptz,
  error_code text,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Database-level guarantee: a dose can be escalated only once.
  constraint reliable_contact_alerts_one_per_dose unique (schedule_id, scheduled_time)
);

create index if not exists reliable_contact_alerts_user_idx
  on public.reliable_contact_alerts (user_id, scheduled_time desc);

create index if not exists reliable_contact_alerts_retry_idx
  on public.reliable_contact_alerts (next_attempt_at)
  where status = 'retry';

create index if not exists reliable_contact_alerts_inflight_idx
  on public.reliable_contact_alerts (updated_at)
  where status in ('pending', 'queued', 'sent');

alter table public.reliable_contact_alerts enable row level security;

-- Users may read their own history. All writes come from the server using the
-- service-role key, so no insert/update/delete policies exist for users.
drop policy if exists "Users read own reliable contact alerts" on public.reliable_contact_alerts;
create policy "Users read own reliable contact alerts"
  on public.reliable_contact_alerts for select to authenticated
  using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------------
create or replace function public.reliable_contact_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists reliable_contact_settings_touch on public.reliable_contact_settings;
create trigger reliable_contact_settings_touch
  before update on public.reliable_contact_settings
  for each row execute function public.reliable_contact_touch_updated_at();

drop trigger if exists reliable_contact_alerts_touch on public.reliable_contact_alerts;
create trigger reliable_contact_alerts_touch
  before update on public.reliable_contact_alerts
  for each row execute function public.reliable_contact_touch_updated_at();
