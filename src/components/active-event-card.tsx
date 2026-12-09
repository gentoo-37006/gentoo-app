import { ActivityIndicator, Linking, Pressable, View } from 'react-native';
import { Link } from 'expo-router';
import {
  Award,
  CalendarDays,
  ExternalLink,
  Globe,
  LayoutGrid,
  MapPin,
  Navigation,
  Trophy,
  Tv,
  type LucideIcon,
} from 'lucide-react-native';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { awardName, ourRecord } from '@/lib/competition';
import { timeAgo } from '@/lib/format';
import { eventDateRange, ftcScoutEventUrl } from '@/lib/ftcscout-event';
import { useFTCScoutAwards } from '@/lib/queries/ftcscout';
import { OUR_TEAM_NUMBER } from '@/lib/team';
import { useEventDay } from '@/lib/use-event-day';
import { cn } from '@/lib/utils';

/** FTC Scout's event types, as people say them. */
const EVENT_TYPES: Record<string, string> = {
  Scrimmage: 'Scrimmage',
  LeagueMeet: 'League meet',
  Qualifier: 'Qualifier',
  LeagueTournament: 'League tournament',
  Championship: 'Championship',
  SuperQualifier: 'Super qualifier',
  FIRSTChampionship: 'FIRST Championship',
  OffSeason: 'Off-season event',
  Kickoff: 'Kickoff',
  Workshop: 'Workshop',
  DemoExhibition: 'Demo',
  VolunteerSignup: 'Volunteer sign-up',
  PracticeDay: 'Practice day',
  Premier: 'Premier event',
};

/** One fact in the row under the title: an icon and its text, side by side. */
function Fact({ icon, children }: { icon: LucideIcon; children: React.ReactNode }) {
  return (
    <View className="max-w-full flex-row items-center gap-1.5">
      <Icon as={icon} size={15} className="text-muted-foreground" />
      <View className="min-w-0 shrink flex-row flex-wrap items-baseline gap-x-1.5">{children}</View>
    </View>
  );
}

function LinkButton({ label, icon, url, accessibilityLabel }: { label: string; icon: LucideIcon; url: string; accessibilityLabel?: string }) {
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={accessibilityLabel ?? label}
      className="flex-row items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 hover:bg-accent/70 active:bg-accent"
      onPress={() => Linking.openURL(url)}
    >
      <Icon as={icon} size={14} className="text-primary" />
      <Text className="text-sm font-semibold text-primary">{label}</Text>
    </Pressable>
  );
}

/** A number and its label on one line, so three of them fit beside the links. */
function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View className="flex-row items-baseline gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5">
      <Text className="text-base font-extrabold tabular-nums">{value}</Text>
      <Text variant="small">{label}</Text>
    </View>
  );
}

/** "Times are Eastern" only matters when the viewer's phone is somewhere else. */
function zoneNote(timezone: string | null | undefined): string | null {
  if (!timezone) return null;
  try {
    const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!local || local === timezone) return null;
  } catch {
    return null;
  }
  return `Event time zone: ${timezone.replace(/_/g, ' ')}`;
}

export function ActiveEventCard() {
  const { setting, code, season, event, lastSynced, status, standings, matches } = useEventDay();
  const awards = useFTCScoutAwards(code, season, { enabled: !!status && status.kind !== 'upcoming' });

  const details = event.data;
  const dates = details ? eventDateRange(details.start, details.end) : '';
  const location = details ? [details.city, details.state, details.country].filter(Boolean).join(', ') : '';
  const directions = details
    ? [details.venue, details.address, details.city, details.state, details.country].filter(Boolean).join(', ')
    : '';
  const synced = lastSynced ? timeAgo(lastSynced) : '';
  const us = standings.find((team) => team.team_number === OUR_TEAM_NUMBER);
  const record = ourRecord(matches, OUR_TEAM_NUMBER);
  const played = record.wins + record.losses + record.ties;
  const ranked = us?.rank != null;
  const ourAwards = (awards.data ?? []).filter((award) => award.teamNumber === OUR_TEAM_NUMBER);
  const typeLabel = details?.type ? EVENT_TYPES[details.type] ?? details.type : null;
  const zone = zoneNote(details?.timezone);
  const size = [
    details?.fieldCount ? `${details.fieldCount} ${details.fieldCount === 1 ? 'field' : 'fields'}` : null,
    standings.length ? `${standings.length} teams` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Card>
      <CardContent className="gap-3 p-4">
        {setting.isPending ? (
          <ActivityIndicator accessibilityLabel="Loading active event" />
        ) : setting.isError ? (
          <View className="items-start gap-2">
            <Text variant="muted">Active event unavailable.</Text>
            <Button label="Retry" variant="outline" size="sm" onPress={() => void setting.refetch()} />
          </View>
        ) : !code ? (
          <View className="items-start gap-2">
            <Text variant="title">No active event</Text>
            <Text variant="muted">Sync an event in Settings to see its details here.</Text>
            <Link href="/settings" asChild>
              <Pressable accessibilityRole="link" className="py-2 active:opacity-70">
                <Text className="font-semibold text-primary">Go to Settings</Text>
              </Pressable>
            </Link>
          </View>
        ) : (
          <>
            {/* Name and status on one line, the code and type right after it. */}
            <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1">
              <Icon as={Trophy} size={18} className="text-primary" />
              <Text variant="title" className="min-w-0 shrink break-words">{details?.name || code}</Text>
              {status ? (
                <Badge
                  variant={status.kind === 'live' ? 'success' : status.kind === 'upcoming' ? 'warning' : 'muted'}
                  label={status.kind === 'live' ? `Live · ${status.label}` : status.label}
                />
              ) : null}
              <Text variant="muted">{code} · {season} season</Text>
              {typeLabel ? <Text variant="small">{typeLabel}{details?.remote ? ' · remote' : ''}</Text> : null}
            </View>
            {event.isLoading ? <ActivityIndicator accessibilityLabel="Loading event details" /> : null}
            {event.isError ? (
              <View className="flex-row flex-wrap items-center gap-2">
                <Text variant="muted">Event details unavailable.</Text>
                <Button label="Retry" variant="outline" size="sm" loading={event.isFetching} onPress={() => void event.refetch()} />
              </View>
            ) : null}

            {/* When, where and how big, side by side; they wrap on a phone. */}
            {dates || details?.venue || location || size ? (
              <View className="flex-row flex-wrap items-center gap-x-5 gap-y-1.5">
                {dates ? (
                  <Fact icon={CalendarDays}>
                    <Text>{dates}</Text>
                    {zone ? <Text variant="small">{zone}</Text> : null}
                  </Fact>
                ) : null}
                {details?.venue || location ? (
                  <Fact icon={MapPin}>
                    {details?.venue ? <Text>{details.venue}</Text> : null}
                    {location ? <Text variant="muted">{location}</Text> : null}
                  </Fact>
                ) : null}
                {size ? (
                  <Fact icon={LayoutGrid}>
                    <Text>{size}</Text>
                  </Fact>
                ) : null}
              </View>
            ) : null}

            {/* Our standing and awards on the left, the links on the right. */}
            <View className="flex-row flex-wrap items-center gap-2">
              {ranked ? (
                <>
                  <Stat value={`#${us!.rank}`} label="Rank" />
                  <Stat value={`${us!.wins}-${us!.losses}-${us!.ties}`} label="W-L-T" />
                  <Stat value={us!.avg_points != null ? us!.avg_points.toFixed(1) : '—'} label="Avg points" />
                </>
              ) : played > 0 ? (
                <Stat value={`${record.wins}-${record.losses}-${record.ties}`} label="W-L-T so far" />
              ) : (
                <Text variant="muted">No results for us yet.</Text>
              )}
              {ourAwards.map((award) => (
                <View
                  key={`${award.type}-${award.placement}-${award.personName ?? ''}`}
                  className="flex-row items-center gap-1.5 rounded-md border border-warning/40 bg-warning/10 px-2.5 py-1.5"
                >
                  <Icon as={Award} size={15} className="text-warning" />
                  <Text className="text-sm font-semibold">
                    {awardName(award.type, award.placement)}
                    {award.personName ? ` · ${award.personName}` : ''}
                  </Text>
                </View>
              ))}
              {/* Pushes the links to the right where there is room; on a phone they just wrap. */}
              <View className="hidden flex-1 md:flex" />
              {details?.liveStreamURL ? <LinkButton label="Livestream" icon={Tv} url={details.liveStreamURL} /> : null}
              {details?.website ? <LinkButton label="Event website" icon={Globe} url={details.website} /> : null}
              {directions ? (
                <LinkButton
                  label="Directions"
                  icon={Navigation}
                  url={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(directions)}`}
                />
              ) : null}
              <LinkButton
                label="FTCScout"
                icon={ExternalLink}
                accessibilityLabel="View event on FTCScout"
                url={ftcScoutEventUrl(season, code)}
              />
              <Text variant="small" className={cn(!synced && 'italic')}>Synced {synced || 'never'}</Text>
            </View>
          </>
        )}
      </CardContent>
    </Card>
  );
}
