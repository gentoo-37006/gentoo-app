/**
 * Pure decisions behind the live parts of the competition screen: the
 * leaderboard, scores that arrive before anyone presses Sync, and how far the
 * event is from our next match.
 *
 * Supabase carries Gentoo's own record IDs. FTC Scout supplies event details
 * and results. Older records can still have saved display fields.
 */
import { allianceOf, hasResult, type ScoredMatch } from '@/lib/competition';
import { matchLabelFor, type MatchInfo, type TeamScore } from '@/lib/types';

// ---- Standings ------------------------------------------------------------------

/** One team's line in FTC Scout's event rankings. */
export type LiveStanding = {
  teamNumber: number;
  name: string | null;
  rank: number | null;
  rp: number | null;
  wins: number;
  losses: number;
  ties: number;
  played: number;
  avgPoints: number | null;
  npAvg: number | null;
  npOpr: number | null;
  avatar: string | null;
};

export type Standing = {
  team_number: number;
  team_name: string | null;
  /** Our scouting row for the team; null when it was never synced. */
  team_id: string | null;
  rank: number | null;
  wins: number;
  losses: number;
  ties: number;
  /** Ranking points; only FTC Scout has them, so null from the synced copy. */
  rp: number | null;
  np_avg: number | null;
  np_opr: number | null;
  team_avatar: string | null;
};

const byRank = (a: Standing, b: Standing) =>
  (a.rank ?? Number.POSITIVE_INFINITY) - (b.rank ?? Number.POSITIVE_INFINITY) || a.team_number - b.team_number;

/** The leaderboard, best first. Teams without a rank yet go last, by number. */
export function standingsFrom(stored: TeamScore[], live: LiveStanding[] | null | undefined): Standing[] {
  const storedByNumber = new Map(stored.map((team) => [team.team_number, team]));

  if (live && live.length > 0) {
    return live
      .map((team) => {
        const ours = storedByNumber.get(team.teamNumber);
        return {
          team_number: team.teamNumber,
          team_name: team.name ?? ours?.team_name ?? null,
          team_id: ours?.team_id ?? null,
          rank: team.rank,
          wins: team.wins,
          losses: team.losses,
          ties: team.ties,
          rp: team.rp,
          np_avg: team.npAvg,
          np_opr: team.npOpr,
          team_avatar: team.avatar,
        };
      })
      .sort(byRank);
  }

  return stored
    .map((team) => ({
      team_number: team.team_number,
      team_name: team.team_name,
      team_id: team.team_id,
      rank: team.official_rank,
      wins: team.official_wins ?? 0,
      losses: team.official_losses ?? 0,
      ties: team.official_ties ?? 0,
      rp: null,
      np_avg: team.official_np_avg ?? null,
      np_opr: team.official_np_opr ?? null,
      team_avatar: null,
    }))
    .sort(byRank);
}

/**
 * The rows to show before "Show all": the top of the table, plus our own row
 * and the teams in our next match when they sit further down.
 */
export function leaderboardRows(standings: Standing[], keep: number[], top = 8): Standing[] {
  return standings.filter((team, index) => index < top || keep.includes(team.team_number));
}

// ---- Matches --------------------------------------------------------------------

/** A match as FTC Scout's REST endpoint returns it. */
export type FTCScoutMatch = {
  id: number;
  tournamentLevel: string;
  /** Playoff bracket series; 0 for qualification matches. */
  series: number | null;
  hasBeenPlayed: boolean;
  scheduledStartTime: string;
  scores: {
    blue: { autoPoints: number; dcPoints: number; penaltyPointsByOpp: number; totalPoints: number };
    red: { autoPoints: number; dcPoints: number; penaltyPointsByOpp: number; totalPoints: number };
  } | null;
  teams: { alliance: string; dq: boolean; teamNumber: number }[];
};

export function toMatchInfo(m: FTCScoutMatch): MatchInfo {
  const alliance = (side: string) =>
    (m.teams ?? []).filter((t) => t.alliance.toLowerCase() === side).map((t) => t.teamNumber);
  const [red1 = null, red2 = null] = alliance('red');
  const [blue1 = null, blue2 = null] = alliance('blue');
  return {
    // FTC Scout numbers quals 1..N but playoffs from 21001 up, so
    // playoff matches need a label or they read as "Match 21001".
    match_number: m.id || 0,
    label: matchLabelFor(m.tournamentLevel, m.series),
    red1,
    red2,
    blue1,
    blue2,
    has_been_played: m.hasBeenPlayed || false,
    tournament_level: m.tournamentLevel || null,
    scheduled_time: m.scheduledStartTime || null,
    red_score: m.scores?.red?.totalPoints ?? null,
    red_auto: m.scores?.red?.autoPoints ?? null,
    red_dc: m.scores?.red?.dcPoints ?? null,
    red_penalty: m.scores?.red?.penaltyPointsByOpp ?? null,
    blue_score: m.scores?.blue?.totalPoints ?? null,
    blue_auto: m.scores?.blue?.autoPoints ?? null,
    blue_dc: m.scores?.blue?.dcPoints ?? null,
    blue_penalty: m.scores?.blue?.penaltyPointsByOpp ?? null,
  };
}

/** Ids we make up for matches FTC Scout has and our synced copy does not. */
export const LIVE_ID_PREFIX = 'live-';
export const isLiveOnly = (match: { id: string }) => match.id.startsWith(LIVE_ID_PREFIX);

/**
 * The synced matches with FTC Scout's fresher teams, times and scores laid
 * over them. Matches that only FTC Scout knows (playoffs posted after the last
 * sync) are added with a made-up id, so they show but cannot be opened.
 */
export function mergeLiveMatches<T extends ScoredMatch>(
  stored: T[],
  live: MatchInfo[] | null | undefined,
  { includeLiveOnly = true } = {},
): T[] {
  if (!live || live.length === 0) return stored;
  const liveByNumber = new Map(live.map((match) => [match.match_number, match]));
  const merged = stored.map((match) => attachLiveMatch(match, liveByNumber.get(match.match_number)));
  if (!includeLiveOnly) return merged;
  const storedNumbers = new Set(stored.map((match) => match.match_number));
  const added = live
    .filter((match) => !storedNumbers.has(match.match_number))
    .map((match) => ({ ...match, id: `${LIVE_ID_PREFIX}${match.match_number}`, assignments: [], created_at: '' }) as unknown as T);

  return [...merged, ...added].sort((a, b) => a.match_number - b.match_number);
}

/** Enrich existing match references without introducing rows with synthetic IDs. */
export function attachLiveMatch<T extends ScoredMatch>(stored: T, live: MatchInfo | undefined): T {
  if (!live) return stored;
  return {
    ...stored,
    ...live,
    label: live.label ?? stored.label,
    scheduled_time: live.scheduled_time ?? stored.scheduled_time,
    red1: live.red1 ?? stored.red1,
    red2: live.red2 ?? stored.red2,
    blue1: live.blue1 ?? stored.blue1,
    blue2: live.blue2 ?? stored.blue2,
  };
}

const matchTime = (match: ScoredMatch) =>
  match.scheduled_time ? new Date(match.scheduled_time).getTime() : Number.POSITIVE_INFINITY;

/**
 * Where the whole event is in its schedule: the match that last finished, the
 * one up now, and how many are still to be played before ours.
 */
export function queueStatus<T extends ScoredMatch>(
  matches: T[],
  team: number
): { lastPlayed: T | null; upNow: T | null; matchesBeforeOurs: number | null } {
  const inOrder = [...matches].sort((a, b) => matchTime(a) - matchTime(b) || a.match_number - b.match_number);
  let lastIndex = -1;
  inOrder.forEach((match, index) => {
    if (hasResult(match)) lastIndex = index;
  });
  // Anything before the last finished match is over, even if its score is missing.
  const remaining = inOrder.slice(lastIndex + 1);
  const oursAt = remaining.findIndex((match) => allianceOf(match, team) !== null);
  return {
    lastPlayed: lastIndex >= 0 ? inOrder[lastIndex] : null,
    upNow: remaining[0] ?? null,
    matchesBeforeOurs: oursAt >= 0 ? oursAt : null,
  };
}
