import { expect, it, jest } from '@jest/globals';
import { render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Text } from '@/components/ui/text';
import { CompetitionTeams, MatchTeams, TeamLabel } from './team-identity';
import { LeaderboardCard } from './leaderboard-card';
import type { Standing } from '@/lib/live-event';

jest.mock('expo-router', () => ({ useRouter: () => ({}) }));
jest.mock('@/lib/demo', () => ({ isDemoMode: () => true }));

it('shows the default team icon beside names, numbers, and compact stats', async () => {
  const team: Standing = {
    team_number: 123, team_name: 'Team Example', team_avatar: null, team_id: null,
    rank: 2, rp: 3, wins: 2, losses: 0, ties: 0, np_avg: 100, np_opr: 42.75,
  };
  const client = new QueryClient();
  const screen = await render(
    <QueryClientProvider client={client}>
      <CompetitionTeams roster={[team]} numbers={[123]}>
        <MatchTeams partners={[123]} opponents={[]} />
        <LeaderboardCard standings={[team]} partners={[]} opponents={[]} running={false}
          updatedAt={0} refreshing={false} onRefresh={jest.fn()} />
      </CompetitionTeams>
    </QueryClientProvider>
  );
  expect(screen.getAllByText('Team Example')).toHaveLength(2);
  expect(screen.getAllByLabelText('Default team icon')).toHaveLength(2);
  expect(screen.getAllByText('123')).toHaveLength(2);
  expect(screen.getByText('NP AVG')).toBeTruthy();
  expect(screen.getByText('100.0')).toBeTruthy();
  expect(screen.getByText('NP OPR')).toBeTruthy();
  expect(screen.getByText('42.75')).toBeTruthy();
  await screen.unmount();
  client.clear();
});

it('names a team inside a sentence, and falls back to the bare number', async () => {
  const client = new QueryClient();
  const screen = await render(
    <QueryClientProvider client={client}>
      <CompetitionTeams roster={[{ team_number: 123, team_name: 'Team Example', team_avatar: null }]} numbers={[]}>
        <Text>Watch <TeamLabel number={123} /></Text>
        <Text>Watch <TeamLabel number={456} /></Text>
      </CompetitionTeams>
    </QueryClientProvider>
  );
  expect(screen.getByText('Watch 123 Team Example')).toBeTruthy();
  expect(screen.getByText('Watch 456')).toBeTruthy();
  await screen.unmount();
  client.clear();
});
