import * as React from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ChevronRight, ListOrdered, RefreshCw } from 'lucide-react-native';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { leaderboardRows, type Standing } from '@/lib/live-event';
import { timeAgo } from '@/lib/format';
import { OUR_TEAM_NUMBER } from '@/lib/team';
import { cn } from '@/lib/utils';
import { TeamIdentity } from './team-identity';

const TOP = 8;

type Props = {
  standings: Standing[];
  partners: number[];
  opponents: number[];
  running: boolean;
  updatedAt: number;
  refreshing: boolean;
  onRefresh: () => void;
};

function rankingMetrics(team: Standing, hasRp: boolean) {
  return [
    { label: 'W-L-T', width: 'w-14', value: team.rank == null ? '—' : `${team.wins}-${team.losses}-${team.ties}` },
    ...(hasRp ? [{ label: 'RP', width: 'w-12', value: team.rp?.toFixed(1) ?? '—' }] : []),
    { label: 'NP AVG', width: 'w-16', value: team.np_avg?.toFixed(1) ?? '—' },
    { label: 'NP OPR', width: 'w-16', value: team.np_opr?.toFixed(2) ?? '—' },
  ];
}

export function LeaderboardCard({ standings, partners, opponents, running, updatedAt, refreshing, onRefresh }: Props) {
  const router = useRouter();
  const [showAll, setShowAll] = React.useState(false);
  const [width, setWidth] = React.useState(0);
  const compact = width < 540;
  const rows = showAll ? standings : leaderboardRows(standings, [OUR_TEAM_NUMBER, ...partners, ...opponents], TOP);
  const hasRp = standings.some((team) => team.rp != null);

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-3">
        <View className="min-w-0 flex-1 gap-0.5">
          <View className="flex-row flex-wrap items-center gap-2">
            <Icon as={ListOrdered} size={16} className="text-primary" />
            <CardTitle>Leaderboard</CardTitle>
            {running && updatedAt > 0 ? <Badge variant="success" label="Live" /> : null}
          </View>
          <Text variant="small">
            {updatedAt ? `Updated ${timeAgo(new Date(updatedAt).toISOString())}` : 'Live standings unavailable'}
          </Text>
        </View>
        <Button variant="outline" size="icon" icon={RefreshCw} accessibilityLabel="Refresh leaderboard"
          loading={refreshing} onPress={onRefresh} />
      </CardHeader>

      <CardContent className="gap-3">
        {standings.length === 0 ? (
          <Text variant="muted">Rankings appear when FTC Scout publishes them.</Text>
        ) : (
          <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
            {!compact ? (
              <View className="flex-row items-center gap-2 border-b border-border px-3 pb-2">
                <Text variant="small" className="w-8 text-center">Rank</Text>
                <Text variant="small" className="flex-1">Team</Text>
                {rankingMetrics(standings[0], hasRp).map(({ label, width }) => (
                  <Text key={label} variant="small" className={cn(width, 'text-right')}>{label}</Text>
                ))}
              </View>
            ) : null}
            {rows.map((team, index) => {
              const us = team.team_number === OUR_TEAM_NUMBER;
              const relation = us ? 'Us' : partners.includes(team.team_number) ? 'Partner' : opponents.includes(team.team_number) ? 'Opponent' : null;
              const metrics = rankingMetrics(team, hasRp);
              const previousRank = rows[index - 1]?.rank;
              const skipped = team.rank != null && previousRank != null && team.rank - previousRank > 1;
              return (
                <View key={team.team_number}>
                  {skipped ? <Text variant="small" className="pb-1 pt-1 text-center">⋯</Text> : null}
                  <Pressable
                    accessibilityRole={team.team_id ? 'link' : 'text'}
                    accessibilityLabel={[
                      team.rank == null ? 'Unranked' : `Rank ${team.rank}`,
                      `Team ${team.team_number}`,
                      team.team_name,
                      relation,
                      ...metrics.map(({ label, value }) => `${label} ${value}`),
                    ].filter(Boolean).join(', ')}
                    disabled={!team.team_id}
                    onPress={() => router.push(`/scouting/pit/${team.team_id}` as any)}
                    className={cn(
                      'flex-row items-start gap-2 border-b border-border py-2.5',
                      compact ? 'px-2' : 'items-center px-3',
                      team.team_id && 'hover:bg-accent/70 active:bg-accent',
                      us && 'bg-primary/10'
                    )}
                  >
                    <Text className={cn('w-8 pt-1 text-center text-sm font-bold tabular-nums', us && 'text-primary')}>
                      {team.rank ?? '—'}
                    </Text>
                    <View className="min-w-0 flex-1 gap-2">
                      <View className="flex-row flex-wrap items-center gap-1.5">
                        <View className="min-w-0 grow basis-32">
                          <TeamIdentity number={team.team_number} stacked />
                        </View>
                        {relation ? <Badge variant={us ? 'default' : relation === 'Partner' ? 'success' : 'outline'}
                          label={relation} className="self-center" singleLine /> : null}
                      </View>
                      {compact ? (
                        <View className="flex-row flex-wrap gap-x-2 gap-y-2">
                          {metrics.map(({ label, value }) => (
                            <View key={label} className="grow basis-14 gap-0.5">
                              <Text variant="small">{label}</Text>
                              <Text className="text-sm font-semibold tabular-nums">{value}</Text>
                            </View>
                          ))}
                        </View>
                      ) : null}
                    </View>
                    {!compact ? metrics.map(({ label, width, value }) => (
                      <Text key={label} className={cn(width, 'text-right text-sm font-medium tabular-nums')}>{value}</Text>
                    )) : null}
                  </Pressable>
                </View>
              );
            })}
          </View>
        )}

        {standings.length > rows.length || showAll ? (
          <Button variant="outline" size="sm" onPress={() => setShowAll(!showAll)}
            label={showAll ? `Show top ${TOP}` : `Show all ${standings.length} teams`}
            icon={ChevronRight} />
        ) : null}
      </CardContent>
    </Card>
  );
}
