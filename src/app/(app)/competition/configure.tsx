import * as React from 'react';
import { View } from 'react-native';
import { Download } from 'lucide-react-native';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Screen, ScreenBackButton, ScreenHeader } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { ResetScoutingCard } from '@/components/competition/reset-scouting';
import { useAuth } from '@/lib/auth';
import { useActiveEventSetting } from '@/lib/use-active-event';
import { timeAgo } from '@/lib/format';
import { useSyncFTCScout } from '@/lib/queries/ftcscout';

export default function ConfigureCompetitionScreen() {
  const { isAdmin } = useAuth();
  const { code: eventCode, lastSynced } = useActiveEventSetting();
  const [draft, setDraft] = React.useState<string | null>(null);
  const sync = useSyncFTCScout();
  const code = draft ?? eventCode;

  const submit = () => {
    const nextCode = code.trim().toUpperCase();
    if (!nextCode || sync.isPending) return;
    sync.mutate(nextCode, { onSuccess: () => setDraft(null) });
  };

  return (
    <Screen maxWidth="max-w-2xl">
      <ScreenBackButton backHref="/competition" />
      <ScreenHeader title="Configure competition" />
      <Card>
        <CardHeader><CardTitle>FTC Scout event</CardTitle></CardHeader>
        <CardContent className="gap-4">
          <View className="gap-1.5">
            <Text variant="small" className="font-semibold">FTC Scout event code</Text>
            <Input
              accessibilityLabel="FTC Scout event code"
              placeholder="e.g. CAONCMP"
              value={code}
              onChangeText={(value) => {
                setDraft(value);
                if (sync.isError || sync.isSuccess) sync.reset();
              }}
              onSubmitEditing={submit}
              editable={!sync.isPending}
              autoCapitalize="characters"
              autoCorrect={false}
              returnKeyType="go"
            />
            <Text variant="small">Syncing sets the active event and makes its teams and matches available for scouting.</Text>
          </View>
          {sync.isError ? (
            <Text accessibilityRole="alert" className="text-sm text-destructive">
              Could not sync event data. {sync.error.message}
            </Text>
          ) : null}
          {sync.isSuccess ? <Text accessibilityLiveRegion="polite" className="text-sm text-success">Event data synced.</Text> : null}
          <View className="flex-row flex-wrap items-center gap-3">
            <Button label="Sync event data" icon={Download} loading={sync.isPending} disabled={!code.trim()} onPress={submit} />
            <Text variant="small">Last synced {lastSynced ? timeAgo(lastSynced) : 'never'}</Text>
          </View>
        </CardContent>
      </Card>
      {isAdmin ? <ResetScoutingCard /> : null}
    </Screen>
  );
}
