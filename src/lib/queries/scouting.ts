import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import {
  demoCapabilityQuestions,
  demoCreateQuestion,
  demoCurrentUserId,
  demoDeleteQuestion,
  demoSubmitPitEntry,
  demoTeamDetail,
  demoTeamScores,
  demoUpdateQuestion,
  isDemoMode,
} from '@/lib/demo';
import { activeEventCode } from '@/lib/queries/settings';
import { useActiveEventSetting } from '@/lib/use-active-event';
import { useFTCScoutStandings } from '@/lib/queries/ftcscout-live';
import type { LiveStanding } from '@/lib/live-event';
import type {
  CapabilityQuestion,
  PitAnswer,
  PitEntry,
  PitReportInput,
  OfficialStats,
  ScoutedTeam,
  TeamScore,
} from '@/lib/types';

export const scoutingKeys = {
  questions: (activeOnly: boolean) => ['capability_questions', activeOnly] as const,
  teamScores: ['team_scores'] as const,
  team: (id: string) => ['scouted_team', id] as const,
  teamEntries: (teamId: string) => ['team_entries', teamId] as const,
};

function liveOfficialStats(standing: LiveStanding): OfficialStats {
  return {
    official_rank: standing.rank,
    official_wins: standing.played > 0 ? standing.wins : null,
    official_losses: standing.played > 0 ? standing.losses : null,
    official_ties: standing.played > 0 ? standing.ties : null,
    official_avg_points: standing.avgPoints,
    official_np_avg: standing.npAvg,
    official_np_opr: standing.npOpr,
  };
}

async function currentUserId(): Promise<string | undefined> {
  if (isDemoMode()) return demoCurrentUserId();
  const { data } = await supabase.auth.getSession();
  return data.session?.user?.id;
}

// ---- Reads ------------------------------------------------------------------

export function useCapabilityQuestions(activeOnly = true) {
  return useQuery({
    queryKey: scoutingKeys.questions(activeOnly),
    queryFn: async (): Promise<CapabilityQuestion[]> => {
      if (isDemoMode()) return demoCapabilityQuestions(activeOnly);
      let query = supabase
        .from('capability_questions')
        .select('*')
        .order('sort_order', { ascending: true });
      if (activeOnly) query = query.eq('active', true);
      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as CapabilityQuestion[];
    },
  });
}

export function useTeamScores() {
  const { code, season, setting } = useActiveEventSetting();
  const live = useFTCScoutStandings(code, season);
  const saved = useQuery({
    queryKey: [...scoutingKeys.teamScores, code, season],
    enabled: !setting.isPending,
    queryFn: async (): Promise<TeamScore[]> => {
      if (isDemoMode()) return demoTeamScores();

      let query = supabase.from('team_scores').select('*').order('team_number');
      if (code) query = query.eq('event_code', code);

      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as TeamScore[];
    },
  });
  const byNumber = new Map((live.data ?? []).map((standing) => [standing.teamNumber, standing]));
  return { ...saved, data: saved.data?.map((team) => {
    const standing = byNumber.get(team.team_number);
    return standing ? { ...team, ...liveOfficialStats(standing), team_name: standing.name ?? team.team_name } : team;
  }) };
}

export type EntryWithDetails = Pick<
  PitEntry, 'id' | 'notes' | 'created_at' | 'average_autonomous_pieces' | 'average_teleop_pieces'
> & {
  scouter: { full_name: string | null; avatar_url: string | null } | null;
  answers: PitAnswer[];
};

export function useTeamDetail(teamId: string) {
  const { code, season } = useActiveEventSetting();
  const saved = useQuery({
    queryKey: scoutingKeys.team(teamId),
    enabled: !!teamId,
    queryFn: async () => {
      if (isDemoMode()) return demoTeamDetail(teamId);

      const { data: team, error: teamErr } = await supabase
        .from('scouted_teams')
        .select('*')
        .eq('id', teamId)
        .maybeSingle();
      if (teamErr) throw teamErr;
      if (!team) return { team: null, entries: [] as EntryWithDetails[] };

      const { data: entries, error: entryErr } = await supabase
        .from('pit_scouting_entries')
        .select(
          '*, scouter:profiles(full_name, avatar_url), answers:pit_scouting_answers(id, entry_id, question_id, answer)'
        )
        .eq('scouted_team_id', team.id)
        .order('created_at', { ascending: false });
      if (entryErr) throw entryErr;

      return {
        team: team as ScoutedTeam,
        entries: (entries ?? []) as unknown as EntryWithDetails[],
      };
    },
  });
  const team = saved.data?.team;
  const live = useFTCScoutStandings(team?.event_code === code ? code : '', season);
  const standing = live.data?.find((candidate) => candidate.teamNumber === team?.team_number);
  return {
    ...saved,
    data: saved.data && team && standing
      ? { ...saved.data, team: { ...team, ...liveOfficialStats(standing), team_name: standing.name ?? team.team_name, stats_synced_at: null } }
      : saved.data,
  };
}

// ---- Submit a pit scouting report ------------------------------------------

export function useSubmitPitEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: PitReportInput): Promise<{ teamId: string }> => {
      if (isDemoMode()) return demoSubmitPitEntry(input);
      const uid = await currentUserId();

      // Find or create the team (without clobbering an existing name).
      const { data: existing, error: findErr } = await supabase
        .from('scouted_teams')
        .select('id, team_name')
        .eq('team_number', input.teamNumber)
        .maybeSingle();
      if (findErr) throw findErr;

      let teamId: string;
      if (existing) {
        teamId = existing.id as string;
        if (input.teamName && !existing.team_name) {
          await supabase.from('scouted_teams').update({ team_name: input.teamName }).eq('id', teamId);
        }
      } else {
        // Scouting a team that isn't on the synced roster still adds it to the
        // event currently being scouted.
        const { data: created, error: createErr } = await supabase
          .from('scouted_teams')
          .insert({
            team_number: input.teamNumber,
            team_name: input.teamName ?? null,
            event_code: await activeEventCode(),
            created_by: uid,
          })
          .select('id')
          .single();
        if (createErr) throw createErr;
        teamId = created.id as string;
      }

      const { data: entry, error: entryErr } = await supabase
        .from('pit_scouting_entries')
        .insert({
          scouted_team_id: teamId,
          scouter_id: uid,
          notes: input.notes ?? null,
          ...(input.average_autonomous_pieces == null ? {} : { average_autonomous_pieces: input.average_autonomous_pieces }),
          ...(input.average_teleop_pieces == null ? {} : { average_teleop_pieces: input.average_teleop_pieces }),
        })
        .select('id')
        .single();
      if (entryErr) throw entryErr;

      if (input.answers.length > 0) {
        const rows = input.answers.map((a) => ({
          entry_id: entry.id,
          question_id: a.questionId,
          answer: a.answer,
        }));
        const { error: ansErr } = await supabase.from('pit_scouting_answers').insert(rows);
        if (ansErr) throw ansErr;
      }

      return { teamId };
    },
    onSuccess: ({ teamId }) => {
      qc.invalidateQueries({ queryKey: scoutingKeys.teamScores });
      qc.invalidateQueries({ queryKey: scoutingKeys.team(teamId) });
    },
  });
}

// ---- Admin: manage capability questions ------------------------------------

function useQuestionMutation<TVars>(fn: (vars: TVars) => Promise<void>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['capability_questions'] });
      qc.invalidateQueries({ queryKey: scoutingKeys.teamScores });
    },
  });
}

export function useCreateQuestion() {
  return useQuestionMutation<{ prompt: string; category: string; weight: number; sort_order: number }>(
    async (vars) => {
      if (isDemoMode()) return demoCreateQuestion(vars);
      const { error } = await supabase.from('capability_questions').insert(vars);
      if (error) throw error;
    }
  );
}

export function useUpdateQuestion() {
  return useQuestionMutation<{ id: string } & Partial<CapabilityQuestion>>(async ({ id, ...patch }) => {
    if (isDemoMode()) return demoUpdateQuestion(id, patch);
    const { error } = await supabase.from('capability_questions').update(patch).eq('id', id);
    if (error) throw error;
  });
}

export function useDeleteQuestion() {
  return useQuestionMutation<string>(async (id) => {
    if (isDemoMode()) return demoDeleteQuestion(id);
    const { error } = await supabase.from('capability_questions').delete().eq('id', id);
    if (error) throw error;
  });
}
