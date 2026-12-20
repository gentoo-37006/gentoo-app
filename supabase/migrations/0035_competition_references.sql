-- FTC Scout match numbers repeat across seasons even when the event code is
-- unchanged. Keep existing match IDs so scouting assignments/reports survive.
-- Season 0 means the event season was never recorded.
alter table public.matches add column event_season integer not null default 0;

with active_event as (
  select value ->> 'eventCode' as code,
    case
      when value ->> 'season' ~ '^[1-9][0-9]{3}$' then (value ->> 'season')::integer
      when value ->> 'last_synced' ~ '^[1-9][0-9]{3}-(0[1-9]|1[0-2])-' then
        left(value ->> 'last_synced', 4)::integer -
        case when substring(value ->> 'last_synced', 6, 2)::integer < 9 then 1 else 0 end
    end as season
  from public.app_settings
  where key = 'active_event'
)
update public.matches m
set event_season = e.season
from active_event e
where m.event_code <> ''
  and m.event_code = e.code
  and e.season is not null;

alter table public.matches
  drop constraint matches_event_match_key,
  add constraint matches_event_season_match_key unique (event_code, event_season, match_number);

-- Legacy display fields may include manually entered information. Retain
-- those fields and their values for existing matches and scouting records.

-- Apply the roster, match references and active-event setting together.
-- This runs as the caller, so the existing approved-member policies apply.
create function public.import_competition_references(
  code text,
  season integer,
  team_numbers integer[],
  match_numbers integer[]
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if code is null or btrim(code) = '' or season is null or season < 1900 then
    raise exception 'An event code and season are required';
  end if;

  -- Serialize imports before they change roster membership, including the
  -- first import when there is no active-event row to lock.
  perform pg_advisory_xact_lock(350035);

  insert into public.scouted_teams (team_number, event_code)
  select distinct number, code from unnest(team_numbers) as teams(number)
  order by number
  on conflict (team_number) do update set event_code = excluded.event_code;

  insert into public.matches (event_code, event_season, match_number)
  select distinct code, season, number from unnest(match_numbers) as matches(number)
  order by number
  on conflict (event_code, event_season, match_number) do nothing;

  insert into public.app_settings (key, value, updated_at)
  values ('active_event', jsonb_build_object('eventCode', code, 'season', season, 'last_synced', now()), now())
  on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
end;
$$;

revoke all on function public.import_competition_references(text, integer, integer[], integer[]) from public;
grant execute on function public.import_competition_references(text, integer, integer[], integer[]) to authenticated;
