import { eventStatus } from '@/lib/competition';
import { mergeLiveMatches, standingsFrom } from '@/lib/live-event';
import { useFTCScoutLive } from '@/lib/queries/ftcscout';
import { useMatches } from '@/lib/queries/matches';
import { useTeamScores } from '@/lib/queries/scouting';
import { useActiveEvent } from '@/lib/use-active-event';
import { useNow } from '@/lib/use-now';

/**
 * Everything the competition screen shows about the active event: the synced
 * copy, with FTC Scout's live rankings and scores laid over it when they load.
 */
export function useEventDay() {
  const active = useActiveEvent();
  const now = useNow();
  const status = active.event.data ? eventStatus(active.event.data, new Date(now)) : null;
  const teams = useTeamScores();
  const stored = useMatches();
  const live = useFTCScoutLive(active.code, active.season, { running: status?.kind === 'live' });

  return {
    ...active,
    status,
    live,
    teams,
    standings: standingsFrom(teams.data ?? [], live.data?.standings),
    matches: mergeLiveMatches(stored.data ?? [], live.data?.matches),
  };
}
