import * as React from 'react';
import { Platform, View } from 'react-native';
import { Image } from 'expo-image';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { SafeAreaProvider, SafeAreaView, initialWindowMetrics } from 'react-native-safe-area-context';
import { ExternalLink, Trash2, X, ZoomIn, ZoomOut } from 'lucide-react-native';
import { DragOverlayProvider } from '@/components/drag-overlay';
import { Button } from '@/components/ui/button';
import { DeleteButton } from '@/components/ui/delete-button';
import { FadeModal } from '@/components/ui/fade-modal';
import { Text } from '@/components/ui/text';
import type { PitMap } from '@/lib/pit-maps';

const MAX_SCALE = 6;
const DOUBLE_TAP_SCALE = 2.5;

/** Pinch to zoom, drag to move, double tap to zoom in and back out. */
function NativeZoomImage({ url }: { url: string }) {
  const scale = useSharedValue(1);
  const startScale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);

  const pinch = Gesture.Pinch()
    .onStart(() => {
      startScale.value = scale.value;
    })
    .onUpdate((event) => {
      scale.value = Math.min(MAX_SCALE, Math.max(1, startScale.value * event.scale));
    })
    .onEnd(() => {
      if (scale.value <= 1.02) {
        scale.value = withTiming(1);
        x.value = withTiming(0);
        y.value = withTiming(0);
      }
    });

  const pan = Gesture.Pan()
    .minPointers(1)
    .maxPointers(2)
    .onStart(() => {
      startX.value = x.value;
      startY.value = y.value;
    })
    .onUpdate((event) => {
      if (scale.value <= 1) return;
      x.value = startX.value + event.translationX;
      y.value = startY.value + event.translationY;
    });

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      const zoomIn = scale.value <= 1.02;
      scale.value = withTiming(zoomIn ? DOUBLE_TAP_SCALE : 1);
      x.value = withTiming(0);
      y.value = withTiming(0);
    });

  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: scale.value }],
  }));

  return (
    <GestureDetector gesture={Gesture.Simultaneous(pinch, pan, doubleTap)}>
      <Animated.View style={[{ flex: 1 }, style]}>
        <Image source={url} contentFit="contain" style={{ width: '100%', height: '100%' }} accessibilityLabel="Pit map" />
      </Animated.View>
    </GestureDetector>
  );
}

/** Fits the window; the zoom button switches to full size inside a scrolling frame. */
function WebZoomImage({ url, zoomed }: { url: string; zoomed: boolean }) {
  return React.createElement(
    'div',
    {
      style: {
        flex: 1,
        minHeight: 0,
        overflow: 'auto',
        display: 'flex',
        alignItems: zoomed ? 'flex-start' : 'center',
        justifyContent: zoomed ? 'flex-start' : 'center',
      },
    },
    React.createElement('img', {
      src: url,
      alt: 'Pit map',
      draggable: false,
      style: zoomed
        ? { width: '220%', maxWidth: 'none', height: 'auto', display: 'block' }
        : { maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', display: 'block' },
    })
  );
}

/** One pit map, full screen. */
export function PitMapViewer({
  map,
  url,
  canRemove,
  removing,
  onRemove,
  onClose,
}: {
  map: PitMap | null;
  url: string | null | undefined;
  canRemove: boolean;
  removing: boolean;
  onRemove: () => void;
  onClose: () => void;
}) {
  const [zoomed, setZoomed] = React.useState(false);
  const [shownId, setShownId] = React.useState<string | null>(null);
  // A different map opens fitted to the window again.
  if ((map?.id ?? null) !== shownId) {
    setShownId(map?.id ?? null);
    setZoomed(false);
  }

  const isWeb = Platform.OS === 'web';

  return (
    <FadeModal visible={!!map} onRequestClose={onClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeAreaProvider initialMetrics={initialWindowMetrics} style={{ flex: 1 }}>
          <DragOverlayProvider>
            <SafeAreaView edges={['top', 'bottom']} className="flex-1 bg-background">
              <View className="flex-row items-center gap-2 border-b border-border px-3 py-2">
                <Text variant="title" numberOfLines={1} className="min-w-0 flex-1">
                  {map?.title ?? ''}
                </Text>
                {isWeb && url ? (
                  <>
                    <Button
                      variant="ghost"
                      size="icon"
                      icon={zoomed ? ZoomOut : ZoomIn}
                      accessibilityLabel={zoomed ? 'Fit the map to the window' : 'Zoom in on the map'}
                      onPress={() => setZoomed((z) => !z)}
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      icon={ExternalLink}
                      accessibilityLabel="Open the map in a new tab"
                      onPress={() => window.open(url, '_blank', 'noopener')}
                    />
                  </>
                ) : null}
                {canRemove ? (
                  <DeleteButton
                    variant="ghost"
                    size="icon"
                    icon={Trash2}
                    accessibilityLabel="Remove this pit map"
                    disabled={removing}
                    onPress={onRemove}
                  />
                ) : null}
                <Button variant="ghost" size="icon" icon={X} accessibilityLabel="Close the map" onPress={onClose} />
              </View>
              <View className="min-h-0 flex-1 overflow-hidden bg-muted">
                {!url ? (
                  <View className="flex-1 items-center justify-center">
                    <Text variant="muted">{url === null ? 'This map could not be loaded.' : 'Loading…'}</Text>
                  </View>
                ) : isWeb ? (
                  <WebZoomImage url={url} zoomed={zoomed} />
                ) : (
                  <NativeZoomImage key={map?.id} url={url} />
                )}
              </View>
              {!isWeb ? (
                <Text variant="small" className="px-4 py-2 text-center">
                  Pinch or double tap to zoom.
                </Text>
              ) : null}
            </SafeAreaView>
          </DragOverlayProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </FadeModal>
  );
}
