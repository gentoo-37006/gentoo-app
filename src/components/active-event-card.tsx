import { ActivityIndicator, Linking, Pressable, View } from 'react-native';
import {
  Award,
  CalendarDays,
  ExternalLink,
  Globe,
  LayoutGrid,
  MapPin,
  Trophy,
  Tv,
  type LucideIcon,
} from 'lucide-react-native';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { awardName, ourRecord } from '@/lib/competition';
import { timeAgo } from '@/lib/format';
import { eventDateRange, ftcScoutEventUrl } from '@/lib/ftcscout-event';
import { useFTCScoutAwards } from '@/lib/queries/ftcscout-live';
import { OUR_TEAM_NUMBER } from '@/lib/team';
import { useEventDay } from '@/lib/use-event-day';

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
      <View className="min-w-0 shrink gap-0.5">{children}</View>
    </View>
  );
}

function LinkButton({ label, icon, url, accessibilityLabel }: { label: string; icon: LucideIcon; url: string; accessibilityLabel?: string }) {
  return (
    <Button
      variant="outline"
      size="sm"
      icon={icon}
      label={label}
      accessibilityRole="link"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={() => Linking.openURL(url)}
    />
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View className="min-w-24 gap-0.5">
      <Text variant="small">{label}</Text>
      <Text className="text-lg font-semibold tabular-nums">{value}</Text>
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

export function ActiveEventCard({ onConfigure }: { onConfigure: () => void }) {
  const { setting, code, season, event, lastSynced, status, standings, matches } = useEventDay();
  const awards = useFTCScoutAwards(code, season, { enabled: !!status && status.kind !== 'upcoming' });

  const details = event.data;
  const dates = details ? eventDateRange(details.start, details.end) : '';
  const location = details ? [details.city, details.state, details.country].filter(Boolean).join(', ') : '';
  const directions = details
    ? [details.venue, details.address, details.city, details.state, details.country].filter(Boolean).join(', ')
    : '';
  const directionsUrl = directions
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(directions)}`
    : null;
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
      {setting.isPending ? (
        <CardContent className="p-5">
          <ActivityIndicator accessibilityLabel="Loading active event" />
        </CardContent>
      ) : setting.isError ? (
        <CardContent className="items-start gap-2 p-5">
          <Text variant="muted">Active event unavailable.</Text>
          <Button label="Retry" variant="outline" size="sm" onPress={() => void setting.refetch()} />
        </CardContent>
      ) : !code ? (
        <>
          <CardHeader>
            <CardTitle>No active event</CardTitle>
            <CardDescription>Sync an FTC Scout event to get started.</CardDescription>
          </CardHeader>
          <CardContent className="items-start">
            <Button variant="outline" size="sm" label="Configure event" onPress={onConfigure} />
          </CardContent>
        </>
      ) : (
        <>
          <CardHeader>
            <View className="flex-row items-start gap-2">
              <Icon as={Trophy} size={18} className="mt-1 shrink-0 text-primary" />
              <View className="min-w-0 flex-1 gap-1">
                <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1">
                  <CardTitle className="max-w-full shrink web:break-words">{details?.name || code}</CardTitle>
                  {status ? (
                    <Badge
                      className="self-center"
                      variant={status.kind === 'live' ? 'success' : status.kind === 'upcoming' ? 'warning' : 'muted'}
                      label={status.kind === 'live' ? `Live · ${status.label}` : status.label}
                    />
                  ) : null}
                </View>
                <View className="flex-row flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <CardDescription>{code} · {season} season</CardDescription>
                  {typeLabel ? (
                    <CardDescription>{typeLabel}</CardDescription>
                  ) : null}
                  {details?.remote ? <CardDescription>Remote</CardDescription> : null}
                </View>
              </View>
            </View>
          </CardHeader>
          <CardContent className="gap-4">
            {event.isLoading ? <ActivityIndicator accessibilityLabel="Loading event details" /> : null}
            {event.isError ? (
              <View className="flex-row flex-wrap items-center gap-2">
                <Text variant="muted">Event details unavailable.</Text>
                <Button label="Retry" variant="outline" size="sm" loading={event.isFetching} onPress={() => void event.refetch()} />
              </View>
            ) : null}

            {/* When, where and how big, side by side; they wrap on a phone. */}
            {dates || directionsUrl || size ? (
              <View className="flex-row flex-wrap items-start gap-x-6 gap-y-3">
                {dates ? (
                  <Fact icon={CalendarDays}>
                    <Text className="text-sm font-medium">{dates}</Text>
                    {zone ? <Text variant="small">{zone}</Text> : null}
                  </Fact>
                ) : null}
                {directionsUrl ? (
                  <Pressable
                    accessibilityRole="link"
                    accessibilityHint="Opens directions in Google Maps"
                    className="max-w-full active:opacity-70"
                    onPress={() => void Linking.openURL(directionsUrl)}
                  >
                    <Fact icon={MapPin}>
                      <Text className="text-sm font-medium text-primary hover:underline">
                        {details?.venue || location || details?.address}
                      </Text>
                      {details?.venue && location ? <Text variant="small">{location}</Text> : null}
                    </Fact>
                  </Pressable>
                ) : null}
                {size ? (
                  <Fact icon={LayoutGrid}>
                    <Text className="text-sm font-medium">{size}</Text>
                  </Fact>
                ) : null}
              </View>
            ) : null}

            <View className="flex-row flex-wrap items-start gap-x-4 gap-y-3">
              {ranked ? (
                <>
                  <Stat value={`#${us.rank}`} label="Rank" />
                  <Stat value={`${us.wins}-${us.losses}-${us.ties}`} label="W-L-T" />
                  <Stat value={us.np_avg?.toFixed(1) ?? '—'} label="NP AVG" />
                  <Stat value={us.np_opr?.toFixed(2) ?? '—'} label="NP OPR" />
                </>
              ) : played > 0 ? (
                <Stat value={`${record.wins}-${record.losses}-${record.ties}`} label="W-L-T so far" />
              ) : (
                <Text variant="muted">No results for us yet.</Text>
              )}
            </View>
            {ourAwards.length ? (
              <View className="flex-row flex-wrap gap-2">
                {ourAwards.map((award) => (
                  <Badge key={`${award.type}-${award.placement}-${award.personName ?? ''}`} variant="outline" className="gap-1.5 py-1">
                    <Icon as={Award} size={14} className="shrink-0 text-warning" />
                    <Text className="min-w-0 shrink text-xs font-semibold">
                      {awardName(award.type, award.placement)}
                      {award.personName ? ` · ${award.personName}` : ''}
                    </Text>
                  </Badge>
                ))}
              </View>
            ) : null}
          </CardContent>
          <CardFooter className="flex-wrap justify-between gap-3 border-t border-border py-3">
            <View className="max-w-full shrink flex-row flex-wrap gap-2">
              {details?.liveStreamURL ? <LinkButton label="Livestream" icon={Tv} url={details.liveStreamURL} /> : null}
              {details?.website ? <LinkButton label="Event website" icon={Globe} url={details.website} /> : null}
              <LinkButton
                label="FTCScout"
                icon={ExternalLink}
                accessibilityLabel="View event on FTCScout"
                url={ftcScoutEventUrl(season, code)}
              />
            </View>
            {synced ? <Text variant="small">Last synced {synced}</Text> : null}
          </CardFooter>
        </>
      )}
    </Card>
  );
}
