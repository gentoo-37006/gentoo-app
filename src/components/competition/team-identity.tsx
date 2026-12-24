import * as React from 'react';
import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Avatar } from '@/components/ui/avatar';
import { Text } from '@/components/ui/text';
import { Badge } from '@/components/ui/badge';
import { populateTeamNames } from '@/lib/api/ftcscout';
import { isDemoMode } from '@/lib/demo';
import { OUR_TEAM_NAME, OUR_TEAM_NUMBER } from '@/lib/team';
import type { TeamInfo } from '@/lib/types';

const Teams = React.createContext(new Map<number, TeamInfo>());
// The default .team-avatar image from FIRST FTC Scoring's composed avatar stylesheet.
const FIRST_TEAM_AVATAR = require('../../../assets/images/first-team-avatar.png');

export function CompetitionTeams({ roster, numbers, children }: {
  roster: TeamInfo[];
  numbers: number[];
  children: React.ReactNode;
}) {
  const directory = new Map(roster.map((team) => [team.team_number, team]));
  const missing = [...new Set(numbers)].filter((n) => !directory.get(n)?.team_name?.trim()).sort((a, b) => a - b);
  const extra = useQuery({
    queryKey: ['competition-team-names', missing],
    enabled: missing.length > 0,
    staleTime: 60 * 60 * 1000,
    queryFn: () => {
      if (isDemoMode()) return [
        { team_number: 9915, team_name: 'Robo Thunder' },
        { team_number: 14133, team_name: 'Junior Cyber Crusaders' },
      ];
      return populateTeamNames(missing.map((team_number) => ({ team_number, team_name: null })));
    },
  });
  for (const team of extra.data ?? []) {
    if (team.team_name) directory.set(team.team_number, team);
  }
  return <Teams.Provider value={directory}>{children}</Teams.Provider>;
}

export function TeamIdentity({ number, alliance, stacked = false }: {
  number: number;
  alliance?: 'red' | 'blue';
  stacked?: boolean;
}) {
  const team = React.useContext(Teams).get(number);
  const name = team?.team_name?.trim() || (number === OUR_TEAM_NUMBER ? OUR_TEAM_NAME : 'Name unavailable');
  return (
    <View className="min-w-0 shrink flex-row items-center gap-1.5">
      <Avatar
        key={team?.team_avatar}
        name={name}
        uri={team?.team_avatar}
        fallbackImage={{ source: FIRST_TEAM_AVATAR, label: 'Default team icon' }}
        size={stacked ? 28 : 22}
        className="rounded-sm"
      />
      {stacked ? (
        <View className="min-w-0 flex-1">
          <Text className="text-sm font-semibold web:break-words">{name}</Text>
          <Text variant="small" className="tabular-nums">{number}</Text>
        </View>
      ) : (
        <>
          {alliance ? (
            <Badge variant={alliance === 'red' ? 'destructive' : 'allianceBlue'} label={String(number)} singleLine />
          ) : (
            <Text className="text-sm font-semibold tabular-nums">{number}</Text>
          )}
          <Text className="shrink text-sm">{name}</Text>
        </>
      )}
    </View>
  );
}

/** A team's number and name as plain text, for use inside a sentence or button. */
export function TeamLabel({ number }: { number: number }) {
  const name = React.useContext(Teams).get(number)?.team_name?.trim()
    || (number === OUR_TEAM_NUMBER ? OUR_TEAM_NAME : null);
  return <>{name ? `${number} ${name}` : String(number)}</>;
}

export function MatchTeams({ partners, opponents }: { partners: number[]; opponents: number[] }) {
  return (
    <View className="gap-1">
      {[...partners, ...opponents].map((number, index) => (
        <View key={number} className="flex-row items-center gap-1">
          <Text variant="small" className="w-8">{index < partners.length ? 'With' : 'Vs'}</Text>
          <TeamIdentity number={number} />
        </View>
      ))}
    </View>
  );
}
