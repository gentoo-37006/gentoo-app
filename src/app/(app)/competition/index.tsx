import * as React from 'react';
import { Pressable, View } from 'react-native';
import { Link, useRouter } from 'expo-router';
import {
  ClipboardList,
  ListOrdered,
  Radio,
  CalendarClock,
  ChevronRight,
  Settings2,
  type LucideIcon,
} from 'lucide-react-native';
import { useNow } from '@/lib/use-now';
import { useBreakpoint } from '@/lib/use-breakpoint';
import { Screen, ScreenHeader } from '@/components/ui/screen';
import { Card, CardContent } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ActiveEventCard } from '@/components/active-event-card';
import { NextMatchCard } from '@/components/competition/next-match-card';
import { CompetitionTeams, TeamIdentity } from '@/components/competition/team-identity';
import { OurMatchesCard } from '@/components/competition/our-matches-card';
import { LeaderboardCard } from '@/components/competition/leaderboard-card';
import { AgendaEditor, EventScheduleCard, JudgingCard } from '@/components/competition/event-schedule';
import { PitMapsCard } from '@/components/competition/pit-maps-card';
import { matchSides, nextMatch, type AgendaKind } from '@/lib/competition';
import { OUR_TEAM_NUMBER } from '@/lib/team';
import { useAuth } from '@/lib/auth';
import { usePitShifts } from '@/lib/queries/schedule';
import { useTalkieRequests, type TalkieWithPeople } from '@/lib/queries/talkie';
import { useEventAgenda } from '@/lib/queries/event-agenda';
import { useEventDay } from '@/lib/use-event-day';
import type { TalkieStatus } from '@/lib/types';
import { formatTime, formatDayLabel, timeAgo } from '@/lib/format';

const TALKIE_BADGE: Record<TalkieStatus, 'warning' | 'secondary' | 'success'> = {
  open: 'warning',
  claimed: 'secondary',
  resolved: 'success',
};

function TalkieRow({ talkie }: { talkie: TalkieWithPeople }) {
  return (
    <Link href={'/talkie' as any} asChild>
      <Pressable accessibilityRole="link" className="gap-2 border-t border-border px-5 py-3 active:bg-accent hover:bg-accent/70">
        <View className="flex-row flex-wrap items-center justify-between gap-2">
          <TeamIdentity number={talkie.team_number} />
          <View className="flex-row flex-wrap items-center gap-2">
            <Text variant="small">{timeAgo(talkie.created_at)}</Text>
            <Badge variant={TALKIE_BADGE[talkie.status]} label={talkie.status} />
          </View>
        </View>
        <Text variant="small">{talkie.reason}</Text>
      </Pressable>
    </Link>
  );
}

type QuickLink = { label: string; href: string; icon: LucideIcon };

// Everything a member opens during an event, one tap away under the event card.
const QUICK_LINKS: QuickLink[] = [
  { label: 'Scouting', href: '/scouting', icon: ClipboardList },
  { label: 'Picklist', href: '/picklist', icon: ListOrdered },
  { label: 'Talkie', href: '/talkie', icon: Radio },
  { label: 'Pit schedule', href: '/schedule', icon: CalendarClock },
];

function CompetitionLink({ link }: { link: QuickLink }) {
  const router = useRouter();
  return (
    <Button
      variant="outline"
      size="sm"
      icon={link.icon}
      label={link.label}
      accessibilityRole="link"
      onPress={() => router.push(link.href as any)}
    />
  );
}

function SectionHeader({ title, href, linkLabel }: { title: string; href: string; linkLabel: string }) {
  return (
    <View className="flex-row flex-wrap items-center justify-between gap-2 px-5 py-4">
      <Text variant="title">{title}</Text>
      <Link href={href as any} asChild>
        <Button accessibilityRole="link" size="sm" variant="ghost" label={linkLabel} icon={ChevronRight} />
      </Link>
    </View>
  );
}

export default function CompetitionScreen() {
  const router = useRouter();
  const { session, isAdmin } = useAuth();
  const uid = session?.user?.id;
  const shifts = usePitShifts();
  const talkies = useTalkieRequests();
  const { code, event, status, standings, matches, live, matchFeed, teams } = useEventDay();
  const agenda = useEventAgenda(code);
  const openConfigure = () => router.push('/competition/configure' as const);
  const [editor, setEditor] = React.useState<{ open: boolean; startWith: AgendaKind | null }>({
    open: false,
    startWith: null,
  });

  const { isDesktop } = useBreakpoint();
  const now = useNow();
  const upcoming = nextMatch(matches, OUR_TEAM_NUMBER, now);
  const sides = upcoming ? matchSides(upcoming, OUR_TEAM_NUMBER) : null;
  const myShifts = (shifts.data ?? [])
    .filter((s) => s.assignee_id === uid && new Date(s.end_time).getTime() > now)
    .slice(0, 3);

  // Open requests first: those still need someone to act on them.
  const latestTalkies = [...(talkies.data ?? [])]
    .sort(
      (a, b) =>
        Number(a.status === 'resolved') - Number(b.status === 'resolved') ||
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    )
    .slice(0, 3);

  const today = new Date(now);
  const pad = (n: number) => String(n).padStart(2, '0');
  const todayValue = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  const eventStart = event.data?.start?.slice(0, 10);
  const defaultDate = eventStart && eventStart > todayValue ? eventStart : todayValue;

  const nextMatchCard = <NextMatchCard matches={matches} standings={standings} />;
  const ourMatchesCard = <OurMatchesCard matches={matches} />;
  const judgingCard = (
    <JudgingCard
      eventCode={code}
      agenda={agenda.items}
      canEdit={isAdmin}
      onAdd={() => setEditor({ open: true, startWith: 'judging' })}
    />
  );
  const scheduleCard = (
    <EventScheduleCard
      eventCode={code}
      agenda={agenda.items}
      matches={matches}
      canEdit={isAdmin}
      onEdit={() => setEditor({ open: true, startWith: null })}
    />
  );
  const leaderboardCard = (
    <LeaderboardCard
      standings={standings}
      partners={sides?.partners ?? []}
      opponents={sides?.opponents ?? []}
      running={status?.kind === 'live'}
      updatedAt={live.data ? live.dataUpdatedAt : 0}
      refreshing={live.isFetching || matchFeed.isFetching}
      onRefresh={() => void Promise.all([live.refetch(), matchFeed.refetch()])}
    />
  );
  const pitMapsCard = <PitMapsCard eventCode={code} />;
  const pitShifts = (
    <Card>
      <SectionHeader title="My pit shifts" href="/schedule" linkLabel="Full schedule" />
      {shifts.isLoading ? null : myShifts.length === 0 ? (
        <CardContent>
          <Text variant="muted">No upcoming pit shifts assigned to you.</Text>
        </CardContent>
      ) : (
        myShifts.map((s) => (
          <View key={s.id} className="flex-row flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3">
            <Text className="text-sm font-semibold tabular-nums">{formatTime(s.start_time)} – {formatTime(s.end_time)}</Text>
            <Text variant="muted">{formatDayLabel(s.start_time)}</Text>
          </View>
        ))
      )}
    </Card>
  );
  const talkieList = (
    <Card>
      <SectionHeader title="Talkies" href="/talkie" linkLabel="All talkies" />
      {talkies.isLoading ? null : latestTalkies.length === 0 ? (
        <CardContent>
          <Text variant="muted">No talkie requests yet.</Text>
        </CardContent>
      ) : (
        latestTalkies.map((t) => <TalkieRow key={t.id} talkie={t} />)
      )}
    </Card>
  );

  return (
    <CompetitionTeams
      roster={[...(teams.data ?? []), ...standings]}
      numbers={[
        ...matches.flatMap((m) => [m.red1, m.red2, m.blue1, m.blue2]).filter((n): n is number => n != null),
        ...latestTalkies.map((t) => t.team_number),
        ...standings.map((s) => s.team_number),
      ]}
    >
      <Screen>
        <ScreenHeader title="Competition">
          <Button variant="outline" size="sm" icon={Settings2} label="Configure"
            accessibilityLabel="Configure competition" onPress={openConfigure} />
        </ScreenHeader>

        <ActiveEventCard onConfigure={openConfigure} />

        <View className="flex-row flex-wrap gap-2">
          {QUICK_LINKS.map((l) => (
            <CompetitionLink key={l.label} link={l} />
          ))}
        </View>

        {isDesktop ? (
          // Two columns: what we have to be at (matches, judging, schedule) on the left, the standings on the right.
          <View className="flex-row items-start gap-4">
            <View className="min-w-0 flex-1 gap-4">
              {ourMatchesCard}
              {judgingCard}
              {scheduleCard}
              {pitMapsCard}
              {pitShifts}
              {talkieList}
            </View>
            <View className="min-w-0 flex-1 gap-4">
              {nextMatchCard}
              {leaderboardCard}
            </View>
          </View>
        ) : (
          // One column, most pressing first: where we have to be next, then the day, then reference material.
          <View className="gap-4">
            {nextMatchCard}
            {judgingCard}
            {scheduleCard}
            {ourMatchesCard}
            {pitShifts}
            {talkieList}
            {leaderboardCard}
            {pitMapsCard}
          </View>
        )}

        {isAdmin ? (
          <AgendaEditor
            visible={editor.open}
            onClose={() => setEditor({ open: false, startWith: null })}
            eventCode={code}
            agenda={agenda.items}
            defaultDate={defaultDate}
            startWith={editor.startWith}
          />
        ) : null}
      </Screen>
    </CompetitionTeams>
  );
}
