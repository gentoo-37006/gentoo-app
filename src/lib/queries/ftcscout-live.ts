import { useQuery } from '@tanstack/react-query';
import { getEventAwards, getEventDetails, getEventMatches, getEventStandings, type FTCScoutAward } from '@/lib/api/ftcscout';
import { demoEventDetails, isDemoMode } from '@/lib/demo';
import { toMatchInfo, type FTCScoutMatch } from '@/lib/live-event';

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

/** Awards for the active event, fetched when requested. */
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

export function useFTCScoutStandings(eventCode: string, season: number, running = false) {
  return useQuery({
    queryKey: ['ftcscout_standings', season, eventCode],
    enabled: !!eventCode && season > 0,
    staleTime: 30_000,
    refetchInterval: running ? 60_000 : false,
    queryFn: () => isDemoMode() ? [] : getEventStandings(eventCode, season),
  });
}

export function useFTCScoutMatches(eventCode: string, season: number, running = false) {
  return useQuery({
    queryKey: ['ftcscout_matches', season, eventCode],
    enabled: !!eventCode && season > 0,
    staleTime: 30_000,
    refetchInterval: running ? 60_000 : false,
    queryFn: async () => {
      if (isDemoMode()) return [];
      const matches = (await getEventMatches(eventCode, season)) as FTCScoutMatch[] | null;
      return (matches ?? []).map(toMatchInfo);
    },
  });
}
