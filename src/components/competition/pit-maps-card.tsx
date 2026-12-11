import * as React from 'react';
import { Platform, Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import { Camera, ImagePlus, Images, Map as MapIcon, Plus } from 'lucide-react-native';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { ModalSheet } from '@/components/ui/modal-sheet';
import { Text } from '@/components/ui/text';
import { PitMapViewer } from '@/components/competition/pit-map-viewer';
import { useAuth } from '@/lib/auth';
import type { PickedPhoto } from '@/lib/part-photo';
import {
  MAX_PIT_MAPS,
  MAX_PIT_MAP_TITLE,
  canRemovePitMap,
  defaultPitMapTitle,
  photographPitMap,
  pickPitMapFromLibrary,
  type PitMap,
} from '@/lib/pit-maps';
import { useAddPitMap, usePitMapUrl, usePitMaps, useRemovePitMap } from '@/lib/queries/pit-maps';
import { cn } from '@/lib/utils';

function pickedPhotoFromFile(file: File): Promise<PickedPhoto> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ uri: String(reader.result), mimeType: file.type || 'image/jpeg' });
    reader.onerror = () => reject(new Error('Could not read that image.'));
    reader.readAsDataURL(file);
  });
}

function MapThumbnail({ map, onOpen }: { map: PitMap; onOpen: () => void }) {
  const { data: url } = usePitMapUrl(map.path);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${map.title}`}
      onPress={onOpen}
      className="w-full overflow-hidden rounded-md border border-border bg-background active:opacity-75 hover:bg-accent/70 sm:w-[48%]"
    >
      <View className="aspect-[4/3] w-full bg-muted">
        {url ? (
          <Image source={url} contentFit="contain" style={{ width: '100%', height: '100%' }} accessible={false} />
        ) : null}
      </View>
      <Text className="px-3 py-2 text-sm font-semibold" numberOfLines={1}>
        {map.title}
      </Text>
    </Pressable>
  );
}

/**
 * The event's pit layout and venue floor plan, as pictures any member can add.
 * Tapping one opens it full screen to zoom in on a team's pit.
 */
export function PitMapsCard({ eventCode }: { eventCode: string }) {
  const { session, isAdmin } = useAuth();
  const userId = session?.user?.id;
  const { maps } = usePitMaps(eventCode);
  const add = useAddPitMap();
  const remove = useRemovePitMap();

  const [adding, setAdding] = React.useState(false);
  const [title, setTitle] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [draggingOver, setDraggingOver] = React.useState(false);
  const [openId, setOpenId] = React.useState<string | null>(null);

  const open = maps.find((m) => m.id === openId) ?? null;
  const { data: openUrl } = usePitMapUrl(open?.path);
  const busy = add.isPending;
  const full = maps.length >= MAX_PIT_MAPS;

  const startAdding = () => {
    setTitle('');
    setError(null);
    setDraggingOver(false);
    setAdding(true);
  };

  const upload = React.useCallback(
    async (pick: () => Promise<PickedPhoto | null>) => {
      setError(null);
      try {
        const photo = await pick();
        if (!photo) return; // cancelled
        await add.mutateAsync({ eventCode, photo, title, userId: userId ?? null });
        setAdding(false);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not upload that map.');
      }
    },
    [add, eventCode, title, userId]
  );

  const uploadWebFile = React.useCallback(
    (file?: File | null) => {
      if (!file || busy) return;
      if (!file.type.startsWith('image/')) {
        setError('Choose an image file (a screenshot or photo of the map).');
        return;
      }
      void upload(() => pickedPhotoFromFile(file));
    },
    [busy, upload]
  );

  const openWebFilePicker = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.addEventListener('change', () => uploadWebFile(input.files?.[0]), { once: true });
    input.click();
  };

  // Pasting a screenshot of the map straight from the clipboard.
  React.useEffect(() => {
    if (Platform.OS !== 'web' || !adding) return;
    const pasteImage = (event: ClipboardEvent) => {
      const file = Array.from(event.clipboardData?.items ?? [])
        .find((item) => item.kind === 'file' && item.type.startsWith('image/'))
        ?.getAsFile();
      if (!file) return;
      event.preventDefault();
      uploadWebFile(file);
    };
    window.addEventListener('paste', pasteImage);
    return () => window.removeEventListener('paste', pasteImage);
  }, [adding, uploadWebFile]);

  const removeOpen = async () => {
    if (!open) return;
    try {
      await remove.mutateAsync({ eventCode, map: open });
      setOpenId(null);
    } catch {
      // The viewer stays open on the map that is still there.
    }
  };

  return (
    <Card>
      <CardContent className="gap-4 p-5">
        <View className="flex-row items-center justify-between gap-2">
          <View className="flex-row items-center gap-2">
            <Icon as={MapIcon} size={16} className="text-primary" />
            <Text variant="label" className="text-muted-foreground">
              Pit maps
            </Text>
          </View>
          {eventCode && !full ? (
            <Button variant="outline" size="sm" label="Add" icon={Plus} accessibilityLabel="Add a pit map" onPress={startAdding} />
          ) : null}
        </View>

        {!eventCode ? (
          <Text variant="muted">Sync an event in Settings to add its pit maps.</Text>
        ) : maps.length === 0 ? (
          <View className="gap-1">
            <Text variant="muted">No pit maps yet.</Text>
            <Text variant="small">Add the pit layout and venue floor plan so everyone can find a team&apos;s pit.</Text>
          </View>
        ) : (
          <View className="flex-row flex-wrap gap-3">
            {maps.map((map) => (
              <MapThumbnail key={map.id} map={map} onOpen={() => setOpenId(map.id)} />
            ))}
          </View>
        )}
      </CardContent>

      <ModalSheet visible={adding} onClose={() => (busy ? undefined : setAdding(false))}>
        <View className="gap-4 rounded-md border-border bg-card p-4 web:border">
          <Text variant="title">Add a pit map</Text>
          <View className="gap-1.5">
            <Text variant="small">Name</Text>
            <Input
              value={title}
              onChangeText={setTitle}
              placeholder={defaultPitMapTitle(maps)}
              maxLength={MAX_PIT_MAP_TITLE}
              editable={!busy}
              accessibilityLabel="Name of the map"
            />
          </View>

          {Platform.OS === 'web' ? (
            React.createElement(
              'div',
              {
                role: 'button',
                tabIndex: busy ? -1 : 0,
                'aria-disabled': busy,
                'aria-label': 'Choose a picture of the map',
                className: cn(
                  'flex min-h-48 select-none items-center justify-center rounded-md border border-dashed border-border bg-muted/40 p-6 outline-none',
                  busy ? 'cursor-default opacity-50' : 'cursor-pointer hover:bg-accent/70',
                  draggingOver && !busy && 'border-primary bg-accent'
                ),
                onClick: () => {
                  if (!busy) openWebFilePicker();
                },
                onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => {
                  if (busy || (event.key !== 'Enter' && event.key !== ' ')) return;
                  event.preventDefault();
                  openWebFilePicker();
                },
                onDragEnter: (event: React.DragEvent<HTMLDivElement>) => {
                  event.preventDefault();
                  if (!busy) setDraggingOver(true);
                },
                onDragOver: (event: React.DragEvent<HTMLDivElement>) => {
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'copy';
                },
                onDragLeave: () => setDraggingOver(false),
                onDrop: (event: React.DragEvent<HTMLDivElement>) => {
                  event.preventDefault();
                  setDraggingOver(false);
                  uploadWebFile(Array.from(event.dataTransfer.files).find((item) => item.type.startsWith('image/')));
                },
              },
              <View className="items-center gap-2" style={{ pointerEvents: 'none' }}>
                <Icon as={ImagePlus} size={28} className="text-primary" />
                <Text className="font-semibold">Drop or paste the map</Text>
                <Text variant="muted">{busy ? 'Uploading…' : 'Choose file'}</Text>
              </View>
            )
          ) : (
            <View className="gap-2">
              <Button
                label="Choose from Photos"
                icon={Images}
                loading={busy}
                disabled={busy}
                onPress={() => void upload(pickPitMapFromLibrary)}
              />
              <Button
                variant="outline"
                label="Take a photo"
                icon={Camera}
                disabled={busy}
                onPress={() => void upload(photographPitMap)}
              />
            </View>
          )}

          {error ? (
            <Text variant="small" className="text-destructive">
              {error}
            </Text>
          ) : null}
          <Button variant="ghost" label="Cancel" disabled={busy} onPress={() => setAdding(false)} />
        </View>
      </ModalSheet>

      <PitMapViewer
        map={open}
        url={openUrl}
        canRemove={!!open && canRemovePitMap(open, userId, isAdmin)}
        removing={remove.isPending}
        onRemove={() => void removeOpen()}
        onClose={() => setOpenId(null)}
      />
    </Card>
  );
}
