import * as React from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ListOrdered, RefreshCw } from 'lucide-react-native';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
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
  /** Teams in our next match, so they can be found in the table at a glance. */
  partners: number[];
  opponents: number[];
  /** The event is running, so the table refreshes itself. */
  running: boolean;
  /** When FTC Scout last answered; 0 when it has not (offline, or demo). */
  updatedAt: number;
  refreshing: boolean;
  onRefresh: () => void;
};

/** Every team at the event in ranking order, with ours and our next match's teams marked. */
export function LeaderboardCard({ standings, partners, opponents, running, updatedAt, refreshing, onRefresh }: Props) {
  const router = useRouter();
  const [showAll, setShowAll] = React.useState(false);
  const [compact, setCompact] = React.useState(true);
  const keep = [OUR_TEAM_NUMBER, ...partners, ...opponents];
  const rows = showAll ? standings : leaderboardRows(standings, keep, TOP);
  const hasRp = standings.some((team) => team.rp != null);

  return (
    <Card>
      <CardContent className="gap-3 p-5">
        <View className="flex-row flex-wrap items-center gap-2">
          <Icon as={ListOrdered} size={16} className="text-primary" />
          <Text variant="title">Leaderboard</Text>
          {running && updatedAt ? <Badge variant="success" label="Live" /> : null}
          <View className="flex-1" />
          <Text variant="small">
            {updatedAt ? `Updated ${timeAgo(new Date(updatedAt).toISOString())}` : 'Live standings unavailable'}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Refresh leaderboard"
            disabled={refreshing}
            onPress={onRefresh}
            className="h-8 w-8 items-center justify-center rounded-md border border-border bg-background hover:bg-accent/70 active:bg-accent"
          >
            {refreshing ? <ActivityIndicator size="small" /> : <Icon as={RefreshCw} size={14} className="text-primary" />}
          </Pressable>
        </View>

        {standings.length === 0 ? (
          <Text variant="muted">Rankings appear when FTC Scout publishes them.</Text>
        ) : (
          <View onLayout={(event) => setCompact(event.nativeEvent.layout.width < 540)}>
            {!compact ? <View className="flex-row items-center gap-2 border-b border-border px-2 pb-1.5">
              <Text variant="small" className="w-8">#</Text>
              <Text variant="small" className="flex-1">Team</Text>
              <Text variant="small" className="w-14 text-right">W-L-T</Text>
              {hasRp ? <Text variant="small" className="w-10 text-right">RP</Text> : null}
              <Text variant="small" className="w-14 text-right">NP AVG</Text>
              <Text variant="small" className="w-16 text-right">NP OPR</Text>
            </View> : null}
            {rows.map((team, index) => {
              const us = team.team_number === OUR_TEAM_NUMBER;
              const partner = partners.includes(team.team_number);
              const opponent = opponents.includes(team.team_number);
              // A gap in rank means rows were left out between this one and the last.
              const skipped = index > 0 && team.rank != null && rows[index - 1].rank != null && team.rank - rows[index - 1].rank! > 1;
              return (
                <View key={team.team_number}>
                  {skipped ? <Text variant="small" className="px-2 leading-3">⋮</Text> : null}
                  <Pressable
                    accessibilityRole={team.team_id ? 'link' : 'text'}
                    disabled={!team.team_id}
                    onPress={() => router.push(`/scouting/pit/${team.team_id}` as any)}
                    className={cn(
                      'gap-1 rounded-md px-2 py-2',
                      !compact && 'flex-row items-center gap-2',
                      team.team_id && 'hover:bg-accent/70 active:bg-accent',
                      us && 'bg-primary/10'
                    )}
                  >
                    <View className={cn('min-w-0 flex-row items-center gap-1.5', !compact && 'flex-1')}>
                      <Text className={cn('w-8 text-sm font-bold tabular-nums', us && 'text-primary')}>
                        {team.rank ?? '—'}
                      </Text>
                      <TeamIdentity number={team.team_number} />
                      {us ? <Badge variant="default" label="Us" singleLine /> : null}
                      {partner ? <Badge variant="success" label="With" singleLine /> : null}
                      {opponent ? <Badge variant="warning" label="Vs" singleLine /> : null}
                    </View>
                    {compact ? (
                      <Text variant="small" className="flex-wrap tabular-nums">
                        {[
                          team.rank != null ? `${team.wins}-${team.losses}-${team.ties}` : 'Unranked',
                          hasRp ? `RP ${team.rp?.toFixed(1) ?? '—'}` : null,
                          `NP AVG ${team.np_avg?.toFixed(1) ?? '—'}`,
                          `NP OPR ${team.np_opr?.toFixed(2) ?? '—'}`,
                        ].filter(Boolean).join(' · ')}
                      </Text>
                    ) : (
                      <>
                      <Text className="w-14 text-right text-sm tabular-nums">
                        {team.rank != null ? `${team.wins}-${team.losses}-${team.ties}` : '—'}
                      </Text>
                      {hasRp ? (
                        <Text className="w-10 text-right text-sm tabular-nums">{team.rp != null ? team.rp.toFixed(1) : '—'}</Text>
                      ) : null}
                      <Text className="w-14 text-right text-sm tabular-nums">
                        {team.np_avg?.toFixed(1) ?? '—'}
                      </Text>
                      <Text className="w-16 text-right text-sm tabular-nums">{team.np_opr?.toFixed(2) ?? '—'}</Text>
                      </>
                    )}
                  </Pressable>
                </View>
              );
            })}
          </View>
        )}

        {standings.length > rows.length || showAll ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => setShowAll(!showAll)}
            className="items-center rounded-md border border-border bg-background py-2 hover:bg-accent/70 active:bg-accent"
          >
            <Text className="text-sm font-semibold text-primary">
              {showAll ? `Show top ${TOP}` : `Show all ${standings.length} teams`}
            </Text>
          </Pressable>
        ) : null}
      </CardContent>
    </Card>
  );
}
