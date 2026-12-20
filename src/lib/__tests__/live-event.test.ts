import { describe, expect, it } from 'vitest';
import {
  isLiveOnly,
  leaderboardRows,
  mergeLiveMatches,
  queueStatus,
  standingsFrom,
  toMatchInfo,
  type FTCScoutMatch,
  type LiveStanding,
} from '../live-event';
import type { ScoredMatch } from '../competition';
import type { TeamScore } from '../types';

const stored = (team_number: number, rank: number | null, extra: Partial<TeamScore> = {}): TeamScore => ({
  team_id: `id-${team_number}`,
  team_number,
  team_name: `Team ${team_number}`,
  score: 0,
  entry_count: 0,
  official_rank: rank,
  official_wins: rank == null ? null : 2,
  official_losses: rank == null ? null : 1,
  official_ties: rank == null ? null : 0,
  official_avg_points: rank == null ? null : 50,
  ...extra,
});

const live = (teamNumber: number, rank: number | null): LiveStanding => ({
  teamNumber,
  name: `Live ${teamNumber}`,
  rank,
  rp: rank == null ? null : 2.5,
  wins: 3,
  losses: 0,
  ties: 0,
  played: 3,
  avgPoints: 77,
  npAvg: 70,
  npOpr: 36.42,
  avatar: 'https://cdn.ftcscout.org/avatars/test.png',
});

const match = (match_number: number, teams: number[], score?: [number, number], minute = match_number): ScoredMatch => ({
  id: `m${match_number}`,
  match_number,
  label: null,
  scheduled_time: new Date(Date.UTC(2026, 10, 21, 16, minute)).toISOString(),
  red1: teams[0] ?? null,
  red2: teams[1] ?? null,
  blue1: teams[2] ?? null,
  blue2: teams[3] ?? null,
  has_been_played: !!score,
  red_score: score?.[0] ?? null,
  blue_score: score?.[1] ?? null,
});

describe('standingsFrom', () => {
  it('orders the synced copy by rank, with unranked teams last', () => {
    const rows = standingsFrom([stored(3, null), stored(1, 2), stored(2, 1)], undefined);
    expect(rows.map((row) => row.team_number)).toEqual([2, 1, 3]);
    expect(rows[0]).toMatchObject({ rank: 1, wins: 2, losses: 1, ties: 0, rp: null, np_avg: null, team_id: 'id-2' });
    expect(rows[2]).toMatchObject({ rank: null, wins: 0 });
  });

  it('prefers the live rankings and keeps our own ids for the links', () => {
    const rows = standingsFrom([stored(1, 1), stored(2, 2)], [live(1, 2), live(2, 1), live(9, 3)]);
    expect(rows.map((row) => row.team_number)).toEqual([2, 1, 9]);
    expect(rows[0]).toMatchObject({ rank: 1, wins: 3, rp: 2.5, np_avg: 70, np_opr: 36.42, team_avatar: live(2, 1).avatar, team_id: 'id-2', team_name: 'Live 2' });
    // A team FTC Scout lists and we never synced still shows, without a link.
    expect(rows[2].team_id).toBeNull();
  });

  it('falls back to the synced copy when the live answer is empty', () => {
    expect(standingsFrom([stored(1, 1)], [])).toHaveLength(1);
    expect(standingsFrom([stored(1, 1)], null)[0].rank).toBe(1);
  });
});

describe('leaderboardRows', () => {
  it('keeps the top of the table plus the teams asked for', () => {
    const table = standingsFrom(Array.from({ length: 12 }, (_, i) => stored(100 + i, i + 1)), undefined);
    const rows = leaderboardRows(table, [110, 101], 3);
    expect(rows.map((row) => row.team_number)).toEqual([100, 101, 102, 110]);
  });
});

describe('mergeLiveMatches', () => {
  const liveMatch = (id: number, played: boolean): FTCScoutMatch => ({
    id,
    tournamentLevel: id > 1000 ? 'DoubleElim' : 'Quals',
    series: id > 1000 ? 1 : 0,
    hasBeenPlayed: played,
    scheduledStartTime: '2026-11-21T17:00:00.000Z',
    scores: played
      ? {
          red: { autoPoints: 10, dcPoints: 20, penaltyPointsByOpp: 0, totalPoints: 30 },
          blue: { autoPoints: 5, dcPoints: 15, penaltyPointsByOpp: 0, totalPoints: 20 },
        }
      : null,
    teams: [
      { alliance: 'Red', dq: false, teamNumber: 1 },
      { alliance: 'Red', dq: false, teamNumber: 2 },
      { alliance: 'Blue', dq: false, teamNumber: 3 },
      { alliance: 'Blue', dq: false, teamNumber: 4 },
    ],
  });

  it('returns the synced matches untouched when nothing live has loaded', () => {
    const synced = [match(1, [1, 2, 3, 4])];
    expect(mergeLiveMatches(synced, undefined)).toBe(synced);
    expect(mergeLiveMatches(synced, [])).toBe(synced);
  });

  it('lays fresh scores over a synced match and keeps its id', () => {
    const merged = mergeLiveMatches([match(1, [1, 2, 3, 4])], [toMatchInfo(liveMatch(1, true))]);
    expect(merged[0]).toMatchObject({ id: 'm1', has_been_played: true, red_score: 30, blue_score: 20 });
    expect(isLiveOnly(merged[0])).toBe(false);
  });

  it('adds matches only FTC Scout knows, marked so they are not opened', () => {
    const merged = mergeLiveMatches([match(1, [1, 2, 3, 4])], [toMatchInfo(liveMatch(21001, false))]);
    expect(merged.map((m) => m.match_number)).toEqual([1, 21001]);
    expect(merged[1]).toMatchObject({ label: 'Playoff 1', red1: 1, blue2: 4 });
    expect(isLiveOnly(merged[1])).toBe(true);
  });

  it('keeps only assignable matches for scouting and preserves manually entered slots', () => {
    const saved = { ...match(1, [111, 222, 333, 444]), assignments: [{ id: 'assignment-1' }] };
    const fresh = { ...toMatchInfo(liveMatch(1, true)), red1: null, scheduled_time: null };
    const merged = mergeLiveMatches([saved], [fresh, toMatchInfo(liveMatch(21001, false))], {
      includeLiveOnly: false,
    });
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({
      id: saved.id,
      assignments: saved.assignments,
      red1: 111,
      scheduled_time: saved.scheduled_time,
      red_score: 30,
    });
  });
});

describe('queueStatus', () => {
  const us = 37006;

  it('counts the matches still to play before ours', () => {
    const queue = queueStatus(
      [match(1, [1, 2, 3, 4], [10, 5]), match(2, [5, 6, 7, 8], [3, 9]), match(3, [1, 5, 2, 6]), match(4, [3, 7, 4, 8]), match(5, [us, 1, 2, 3])],
      us
    );
    expect(queue.lastPlayed?.match_number).toBe(2);
    expect(queue.upNow?.match_number).toBe(3);
    expect(queue.matchesBeforeOurs).toBe(2);
  });

  it('says zero when we are the next match on', () => {
    const queue = queueStatus([match(1, [1, 2, 3, 4], [10, 5]), match(2, [us, 6, 7, 8])], us);
    expect(queue.matchesBeforeOurs).toBe(0);
  });

  it('treats a match before the last result as over even without a score', () => {
    const queue = queueStatus([match(1, [us, 2, 3, 4]), match(2, [5, 6, 7, 8], [1, 2]), match(3, [1, 2, 3, 4])], us);
    expect(queue.lastPlayed?.match_number).toBe(2);
    expect(queue.matchesBeforeOurs).toBeNull();
  });

  it('has nothing to report before the first result or with no matches', () => {
    expect(queueStatus([], us)).toEqual({ lastPlayed: null, upNow: null, matchesBeforeOurs: null });
    expect(queueStatus([match(1, [us, 2, 3, 4])], us)).toMatchObject({ lastPlayed: null, matchesBeforeOurs: 0 });
  });
});
