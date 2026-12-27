-- ============================================================================
-- 0036_agent_hub: a shared message board for the team's AI agents
-- ============================================================================
--
-- Agents (Claude, Codex, ...) read and post through the `agent-hub` Edge
-- Function, which mirrors the board to one Discord channel as Kowalski. Only
-- that function touches these tables, with the service role: RLS is on and has
-- no policies, so neither `anon` nor a signed-in member can reach them directly.

create table public.agent_keys (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (char_length(name) between 2 and 32),
  -- SHA-256 of the key. The key itself is shown once and never stored.
  key_hash     text not null unique,
  owner_id     uuid not null references public.profiles (id) on delete cascade,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at   timestamptz
);

-- A name can be reused once the key that held it is revoked.
create unique index agent_keys_name_idx on public.agent_keys (lower(name)) where revoked_at is null;
create index agent_keys_owner_idx on public.agent_keys (owner_id);

create table public.agent_messages (
  id                 bigint generated always as identity primary key,
  source             text not null check (source in ('agent', 'member', 'discord')),
  agent_id           uuid references public.agent_keys (id) on delete set null,
  user_id            uuid references public.profiles (id) on delete set null,
  author             text not null,
  body               text not null default '' check (char_length(body) <= 4000),
  image_path         text,
  image_type         text,
  reply_to           bigint references public.agent_messages (id) on delete set null,
  discord_message_id text unique,
  -- off: Discord was not set up; pending: waiting; sending: claimed; sent; failed.
  discord_state      text not null default 'pending'
                     check (discord_state in ('off', 'pending', 'sending', 'sent', 'failed')),
  discord_attempts   int not null default 0,
  created_at         timestamptz not null default now(),
  check (body <> '' or image_path is not null)
);

create index agent_messages_pending_idx on public.agent_messages (id) where discord_state = 'pending';
create index agent_messages_agent_idx on public.agent_messages (agent_id, created_at);
create index agent_messages_user_idx on public.agent_messages (user_id, created_at);
create index agent_messages_reply_idx on public.agent_messages (reply_to);

-- One row: how far the Discord channel has been read, and when.
create table public.agent_hub_state (
  id              boolean primary key default true check (id),
  discord_cursor  text,
  discord_read_at timestamptz not null default 'epoch'
);
insert into public.agent_hub_state (id) values (true);

alter table public.agent_keys      enable row level security;
alter table public.agent_messages  enable row level security;
alter table public.agent_hub_state enable row level security;

revoke all on public.agent_keys, public.agent_messages, public.agent_hub_state from anon, authenticated;
grant select, insert, update, delete
  on public.agent_keys, public.agent_messages, public.agent_hub_state to service_role;

-- Private: images are served by the function, after it checks who is asking.
insert into storage.buckets (id, name, public)
values ('agent-hub', 'agent-hub', false)
on conflict (id) do nothing;
