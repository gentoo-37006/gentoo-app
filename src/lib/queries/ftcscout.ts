import { useMutation, useQueryClient } from '@tanstack/react-query';
import { currentSeason, getEventMatches, getEventTeams } from '@/lib/api/ftcscout';
import { isDemoMode } from '@/lib/demo';
import { toMatchInfo, type FTCScoutMatch } from '@/lib/live-event';
import { supabase } from '@/lib/supabase';
import { matchKeys } from './matches';
import { picklistKey } from './picklist';
import { scoutingKeys } from './scouting';
import { ACTIVE_EVENT_KEY, appSettingKey } from './settings';

export function useSyncFTCScout() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (eventCode: string) => {
      if (isDemoMode()) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        return;
      }

      const season = currentSeason();
      const [matches, teams] = await Promise.all([
        getEventMatches(eventCode, season) as Promise<FTCScoutMatch[] | null>,
        getEventTeams(eventCode, season) as Promise<{ teamNumber: number }[] | null>,
      ]);
      const matchNumbers = (matches ?? []).map((match) => match.id);
      const teamNumbers = (teams ?? []).map((team) => team.teamNumber);

      const { error } = await supabase.rpc('import_competition_references', {
        code: eventCode,
        season,
        team_numbers: teamNumbers,
        match_numbers: matchNumbers,
      });
      if (error) throw error;
      qc.setQueryData(['ftcscout_matches', season, eventCode], (matches ?? []).map(toMatchInfo));
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: appSettingKey(ACTIVE_EVENT_KEY) });
      qc.invalidateQueries({ queryKey: matchKeys.all });
      qc.invalidateQueries({ queryKey: scoutingKeys.teamScores });
      qc.invalidateQueries({ queryKey: picklistKey });
      qc.invalidateQueries({ queryKey: ['ftcscout_standings'] });
    },
  });
}
