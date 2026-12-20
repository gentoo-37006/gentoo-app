import { eventStatus } from '@/lib/competition';
import { standingsFrom } from '@/lib/live-event';
import { useFTCScoutStandings } from '@/lib/queries/ftcscout-live';
import { useMatches } from '@/lib/queries/matches';
import { useTeamScores } from '@/lib/queries/scouting';
import { useActiveEvent } from '@/lib/use-active-event';
import { useNow } from '@/lib/use-now';

/**
 * FTC Scout event data joined with Gentoo's scouting references.
 */
export function useEventDay() {
  const active = useActiveEvent();
  const now = useNow();
  const status = active.event.data ? eventStatus(active.event.data, new Date(now)) : null;
  const teams = useTeamScores();
  const running = status?.kind === 'live';
  const matches = useMatches({ running, includeLiveOnly: true });
  const live = useFTCScoutStandings(active.code, active.season, running);

  return {
    ...active,
    status,
    live,
    matchFeed: matches.live,
    teams,
    standings: standingsFrom(teams.data ?? [], live.data),
    matches: matches.data ?? [],
  };
}
