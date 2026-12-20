import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ChevronRight, Swords } from 'lucide-react-native';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { matchResult, matchSides, ourMatches, type Alliance } from '@/lib/competition';
import { isLiveOnly } from '@/lib/live-event';
import { formatDayLabel, formatTime } from '@/lib/format';
import type { MatchWithAssignments } from '@/lib/queries/matches';
import { OUR_TEAM_NUMBER } from '@/lib/team';
import { matchTitle } from '@/lib/types';
import { cn } from '@/lib/utils';
import { TeamIdentity } from './team-identity';

const OUTCOME = {
  win: { label: 'Win', variant: 'success' },
  loss: { label: 'Loss', variant: 'destructive' },
  tie: { label: 'Tie', variant: 'muted' },
} as const;

function AllianceLineup({ alliance, teams, score, ours = false }: {
  alliance: Alliance;
  teams: number[];
  score?: number;
  ours?: boolean;
}) {
  const color = alliance === 'red' ? 'Red' : 'Blue';
  return (
    <View className={cn(
      'min-w-0 grow basis-44 gap-2 border-l-2 px-3 py-2.5',
      alliance === 'red' ? 'border-destructive bg-destructive/10' : 'border-alliance-blue bg-alliance-blue/10'
    )}>
      <View className="flex-row items-center justify-between gap-2">
        <View className="min-w-0 flex-1">
          <Text className="text-sm font-semibold">{ours ? 'Our alliance' : 'Opponents'}</Text>
          <Text variant="small">{color} alliance</Text>
        </View>
        {score != null ? <Text className="shrink-0 text-lg font-bold tabular-nums">{score}</Text> : null}
      </View>
      {teams.map((number) => (
        <View key={number} className="flex-row flex-wrap items-center gap-1.5">
          <View className="min-w-0 grow basis-24">
            <TeamIdentity number={number} stacked />
          </View>
          {ours ? <Badge variant={number === OUR_TEAM_NUMBER ? 'default' : 'outline'}
            label={number === OUR_TEAM_NUMBER ? 'Us' : 'Partner'} singleLine /> : null}
        </View>
      ))}
      {ours && teams.length === 1 ? <Text variant="small">Partner not listed</Text> : null}
      {!ours && teams.length === 0 ? <Text variant="small">Opponents not listed</Text> : null}
    </View>
  );
}

/** Every match we're in: the alliance we're on, who's with and against us, and how it went. */
export function OurMatchesCard({ matches }: { matches: MatchWithAssignments[] }) {
  const router = useRouter();
  const ours = ourMatches(matches, OUR_TEAM_NUMBER);

  return (
    <Card>
      <CardContent className="gap-3 p-5">
        <View className="flex-row items-center gap-2">
          <Icon as={Swords} size={16} className="text-primary" />
          <Text variant="title">Our matches</Text>
          {ours.length > 0 ? <Text variant="small">· {ours.length}</Text> : null}
        </View>
        {ours.length === 0 ? (
          <Text variant="muted">Our matches show here once the schedule is synced.</Text>
        ) : (
          <View>
            {ours.map((match) => {
              const sides = matchSides(match, OUR_TEAM_NUMBER)!;
              const result = matchResult(match, OUR_TEAM_NUMBER);
              return (
                <Pressable
                  key={match.id}
                  // A match only FTC Scout knows has no page of ours to open yet.
                  disabled={isLiveOnly(match)}
                  accessibilityRole={isLiveOnly(match) ? 'text' : 'link'}
                  onPress={() => router.push(`/scouting/matches/${match.id}` as any)}
                  className={cn('gap-2.5 border-t border-border py-3', !isLiveOnly(match) && 'hover:bg-accent/50 active:bg-accent')}
                >
                  <View className="flex-row items-center gap-3">
                    <View className="min-w-0 flex-1">
                      <Text className="text-sm font-bold">{matchTitle(match)}</Text>
                      <Text variant="small">
                        {match.scheduled_time ? `${formatDayLabel(match.scheduled_time)} · ${formatTime(match.scheduled_time)}` : 'Time TBA'}
                      </Text>
                    </View>
                    {result ? (
                      <Badge {...OUTCOME[result.outcome]} className="self-center" singleLine />
                    ) : (
                      <Badge variant="muted" label={match.has_been_played ? 'Awaiting score' : 'Scheduled'} className="self-center" />
                    )}
                    {!isLiveOnly(match) ? <Icon as={ChevronRight} size={16} className="shrink-0 text-muted-foreground" /> : null}
                  </View>
                  <View className="flex-row flex-wrap gap-2">
                    <AllianceLineup alliance={sides.alliance} teams={[OUR_TEAM_NUMBER, ...sides.partners]} score={result?.ours} ours />
                    <AllianceLineup alliance={sides.alliance === 'red' ? 'blue' : 'red'} teams={sides.opponents} score={result?.theirs} />
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
      </CardContent>
    </Card>
  );
}
