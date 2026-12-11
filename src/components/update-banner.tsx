import * as React from 'react';
import { View } from 'react-native';
import { usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RefreshCw } from 'lucide-react-native';
import { Text } from '@/components/ui/text';
import { Icon } from '@/components/ui/icon';
import { Button } from '@/components/ui/button';
import { useAppUpdate } from '@/lib/app-update';
import { canOfferUpdate } from '@/lib/native-update-policy';

/**
 * Banner shown as soon as a newer deploy is live, on web and on phones. Reloading
 * loads it; "Later" hides the banner until the next deploy. Hidden on the Driver
 * Station so it never covers the controls.
 */
export function UpdateBanner() {
  const { available, reload, dismiss } = useAppUpdate();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();

  if (!available || !canOfferUpdate(pathname)) return null;

  return (
    <View
      className="absolute inset-x-0 items-center px-4"
      style={{ bottom: insets.bottom + 16, pointerEvents: 'box-none' }}
    >
      <View className="w-full max-w-md flex-row items-center gap-3 rounded-xl border border-border bg-card p-3 shadow-lg">
        <Icon as={RefreshCw} size={18} className="text-primary" />
        <View className="flex-1">
          <Text className="font-semibold">An update is available</Text>
          <Text variant="small" className="text-muted-foreground">
            Reload to get the latest Gentoo.
          </Text>
        </View>
        <Button size="sm" variant="ghost" label="Later" onPress={dismiss} />
        <Button size="sm" label="Reload" icon={RefreshCw} onPress={reload} />
      </View>
    </View>
  );
}
