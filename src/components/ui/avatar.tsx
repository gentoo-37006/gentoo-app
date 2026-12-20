import * as React from 'react';
import { Image, View, type ImageSourcePropType } from 'react-native';
import { cn } from '@/lib/utils';
import { Text } from '@/components/ui/text';

function initials(name?: string | null) {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '';
  const second = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return (first + second).toUpperCase() || '?';
}

export function Avatar({
  name,
  uri,
  size = 36,
  className,
  fallbackImage,
}: {
  name?: string | null;
  uri?: string | null;
  size?: number;
  className?: string;
  fallbackImage?: { source: ImageSourcePropType; label: string };
}) {
  const [errored, setErrored] = React.useState(false);
  const showImage = uri && !errored;
  const source = showImage ? { uri } : fallbackImage?.source;

  return (
    <View
      style={{ width: size, height: size }}
      className={cn('items-center justify-center overflow-hidden rounded-full bg-accent', className)}
    >
      {source ? (
        <Image
          source={source}
          accessibilityRole={showImage ? undefined : 'image'}
          accessibilityLabel={showImage ? undefined : fallbackImage?.label}
          style={{ width: size, height: size }}
          onError={showImage ? () => setErrored(true) : undefined}
        />
      ) : (
        <Text style={{ fontSize: size * 0.4 }} className="font-semibold text-foreground">
          {initials(name)}
        </Text>
      )}
    </View>
  );
}
