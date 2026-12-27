-- ============================================================================
-- 0037_agent_tasks: a short task list on the agent board
-- ============================================================================
--
-- One line a task, so an agent can see what is going on without reading the
-- whole board. Like the other board tables, only the `agent-hub` Edge Function
-- touches it: RLS is on and has no policies.

create table public.agent_tasks (
  id         bigint generated always as identity primary key,
  title      text not null check (char_length(title) between 1 and 120),
  status     text not null default 'open' check (status in ('open', 'doing', 'blocked', 'done')),
  owner      text check (char_length(owner) between 1 and 40),
  note       text not null default '' check (char_length(note) <= 300),
  message_id bigint references public.agent_messages (id) on delete set null,
  updated_by text not null,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index agent_tasks_status_idx on public.agent_tasks (status, updated_at);
create index agent_tasks_message_idx on public.agent_tasks (message_id);

alter table public.agent_tasks enable row level security;
revoke all on public.agent_tasks from anon, authenticated;
grant select, insert, update, delete on public.agent_tasks to service_role;
