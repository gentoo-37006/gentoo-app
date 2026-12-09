import {
  currentSeason,
  getEventAwards,
  getEventDetails,
  getEventMatches,
  getEventStandings,
  getEventTeams,
  populateTeamNames,
  type FTCScoutAward,
} from '@/lib/api/ftcscout';
import { demoEventDetails, isDemoMode } from '@/lib/demo';
import { supabase } from '@/lib/supabase';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { matchKeys } from './matches';
import { picklistKey } from './picklist';
import { scoutingKeys } from './scouting';
import { ACTIVE_EVENT_KEY, useSetAppSetting } from './settings';
import { toMatchInfo, type FTCScoutMatch, type LiveStanding } from '../live-event';
import { MatchInfo, TeamInfo } from '../types';

interface FTCScoutTeamInput {
  teamNumber: number;
}

export function useFTCScoutEvent(eventCode: string, season: number) {
  return useQuery({
    queryKey: ['ftcscout_event', season, eventCode],
    enabled: !!eventCode,
    staleTime: 30 * 60_000,
    retry: 1,
    queryFn: async () => {
      if (isDemoMode()) return demoEventDetails(eventCode, season);
      if (!eventCode) return null;
      return getEventDetails(eventCode, season);
    },
  });
}

/** Awards given at the event, for showing ours; refreshed every few minutes while it runs. */
export function useFTCScoutAwards(eventCode: string, season: number, { enabled = true } = {}) {
  return useQuery({
    queryKey: ['ftcscout_awards', season, eventCode],
    enabled: !!eventCode && enabled,
    staleTime: 5 * 60_000,
    retry: 1,
    queryFn: async (): Promise<FTCScoutAward[]> => {
      if (isDemoMode()) return [];
      return getEventAwards(eventCode, season);
    },
  });
}

/**
 * Rankings and scores straight from FTC Scout, so the competition screen keeps
 * up between syncs. Asked for again every minute while the event is running.
 * Offline (robot Wi-Fi) this simply fails and the screen keeps the synced copy.
 */
export function useFTCScoutLive(eventCode: string, season: number, { running = false } = {}) {
  return useQuery({
    queryKey: ['ftcscout_live', season, eventCode],
    enabled: !!eventCode,
    staleTime: 30_000,
    refetchInterval: running ? 60_000 : false,
    retry: 1,
    queryFn: async (): Promise<{ standings: LiveStanding[]; matches: MatchInfo[] } | null> => {
      if (isDemoMode()) return null;
      const [standings, matches] = await Promise.all([
        getEventStandings(eventCode, season),
        getEventMatches(eventCode, season) as Promise<FTCScoutMatch[] | null>,
      ]);
      return { standings, matches: (matches ?? []).map(toMatchInfo) };
    },
  });
}

export function useSyncFTCScout() {
  const qc = useQueryClient();
  const setSetting = useSetAppSetting();

  return useMutation({
    mutationFn: async (eventCode: string) => {
      if (isDemoMode()) {
        await new Promise((r) => setTimeout(r, 1000));
        return;
      }

      // 1. Fetch from FTC Scout
      const season = currentSeason();
      const matchesData = (await getEventMatches(eventCode, season)) as FTCScoutMatch[] | null;
      const teamsData = (await getEventTeams(eventCode, season)) as FTCScoutTeamInput[] | null;
      // 2. Parse into clean arrays. The event endpoint only returns numbers, so
      // names come from the GraphQL endpoint.
      const teams: TeamInfo[] = await populateTeamNames(
        (teamsData ?? []).map((t) => ({ team_number: t.teamNumber, team_name: null }))
      );

      const matches: MatchInfo[] = (matchesData ?? []).map(toMatchInfo);

      // 3. Official standings, kept alongside our own scouting, so the
      // leaderboard still has something to show with no internet. They come
      // from the rankings query: the teams endpoint above no longer has stats.
      // A team with no rank yet is left as it was. If the rankings fail, the
      // roster and schedule still sync.
      const syncedAt = new Date().toISOString();
      const standings = await getEventStandings(eventCode, season).catch(() => []);
      const statsByNumber = new Map(standings.map((team) => [team.teamNumber, team]));
      const officialStats = (teamNumber: number) => {
        const s = statsByNumber.get(teamNumber);
        if (!s || s.rank == null) return {};
        return {
          official_rank: s.rank,
          official_wins: s.wins,
          official_losses: s.losses,
          official_ties: s.ties,
          official_avg_points: s.avgPoints,
          stats_synced_at: syncedAt,
        };
      };

      // 4. Upsert the roster. Teams whose name lookup failed are written without
      // the column so a bad lookup can't blank a name that's already stored.
      const upsertTeams = async (rows: Record<string, unknown>[]) => {
        if (rows.length === 0) return;
        const { error } = await supabase
          .from('scouted_teams')
          .upsert(rows, { onConflict: 'team_number' });
        if (error) throw error;
      };
      await upsertTeams(
        teams
          .filter((t) => t.team_name)
          .map((t) => ({ ...t, event_code: eventCode, ...officialStats(t.team_number) }))
      );
      await upsertTeams(
        teams
          .filter((t) => !t.team_name)
          .map((t) => ({
            team_number: t.team_number,
            event_code: eventCode,
            ...officialStats(t.team_number),
          }))
      );

      // 5. Upsert the schedule.
      if (matches.length > 0) {
        const { error } = await supabase
          .from('matches')
          .upsert(
            matches.map((m) => ({ ...m, event_code: eventCode })),
            { onConflict: 'event_code,match_number' }
          );
        if (error) throw error;
      }

      // 6. Point the app at this event.
      await setSetting.mutateAsync({
        key: ACTIVE_EVENT_KEY,
        value: { eventCode, season, last_synced: new Date().toISOString() },
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: matchKeys.all });
      qc.invalidateQueries({ queryKey: scoutingKeys.teamScores });
      qc.invalidateQueries({ queryKey: picklistKey });
    },
  });
}
