import * as React from 'react';
import { standingsFrom } from '@/lib/live-event';
import { useFTCScoutStandings } from '@/lib/queries/ftcscout-live';
import { useTeamScores } from '@/lib/queries/scouting';
import { useActiveEventSetting } from '@/lib/use-active-event';
import { CompetitionTeams } from './team-identity';

/**
 * Names and icons for the team numbers on a screen that doesn't already load
 * the event's standings. Numbers outside the active event are looked up.
 */
export function EventTeams({ numbers, children }: { numbers: number[]; children: React.ReactNode }) {
  const { code, season } = useActiveEventSetting();
  const teams = useTeamScores();
  const live = useFTCScoutStandings(code, season);
  return (
    <CompetitionTeams
      roster={[...(teams.data ?? []), ...standingsFrom(teams.data ?? [], live.data)]}
      // Until the event's own teams load, every number would look unknown.
      numbers={teams.isPending || live.isLoading ? [] : numbers}
    >
      {children}
    </CompetitionTeams>
  );
}
