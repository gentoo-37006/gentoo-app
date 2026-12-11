import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { demoAppSetting, demoSetAppSetting, isDemoMode } from '@/lib/demo';
import type { PickedPhoto } from '@/lib/part-photo';
import {
  MAX_PIT_MAPS,
  PIT_MAPS_KEY,
  cleanPitMapTitle,
  newPitMapId,
  pitMapsForEvent,
  removePitMapObject,
  signedPitMapUrl,
  uploadPitMap,
  type PitMap,
} from '@/lib/pit-maps';
import { appSettingKey, useAppSetting } from '@/lib/queries/settings';
import { supabase } from '@/lib/supabase';

export function usePitMaps(eventCode: string) {
  const setting = useAppSetting(PIT_MAPS_KEY, { enabled: !!eventCode });
  return {
    maps: pitMapsForEvent(setting.data?.value, eventCode),
    isPending: !!eventCode && setting.isPending,
    isError: setting.isError,
  };
}

/** Signed URL for a map, refreshed well inside its one-hour life. */
export function usePitMapUrl(path: string | null | undefined) {
  return useQuery({
    queryKey: ['pit_map_url', path ?? ''],
    enabled: !!path,
    staleTime: 45 * 60 * 1000,
    queryFn: () => signedPitMapUrl(path!),
  });
}

/**
 * The list is one JSON value that any member may edit, so every change reads
 * the saved copy first and writes that copy plus its own edit. Two people
 * uploading in the same second can still lose one entry; the picture stays in
 * the bucket and uploading again fixes it.
 */
async function savedMaps(eventCode: string): Promise<PitMap[]> {
  if (isDemoMode()) return pitMapsForEvent((await demoAppSetting(PIT_MAPS_KEY))?.value, eventCode);
  const { data, error } = await supabase.from('app_settings').select('value').eq('key', PIT_MAPS_KEY).maybeSingle();
  if (error) throw error;
  return pitMapsForEvent(data?.value, eventCode);
}

async function writeMaps(eventCode: string, maps: PitMap[]) {
  const value = { eventCode, maps };
  if (isDemoMode()) return demoSetAppSetting(PIT_MAPS_KEY, value);
  const { error } = await supabase
    .from('app_settings')
    .upsert({ key: PIT_MAPS_KEY, value, updated_at: new Date().toISOString() });
  if (error) throw error;
}

export function useAddPitMap() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      eventCode,
      photo,
      title,
      userId,
    }: {
      eventCode: string;
      photo: PickedPhoto;
      title: string;
      userId: string | null;
    }) => {
      if ((await savedMaps(eventCode)).length >= MAX_PIT_MAPS) {
        throw new Error(`An event can have up to ${MAX_PIT_MAPS} maps. Remove one first.`);
      }
      const id = newPitMapId();
      const path = await uploadPitMap(eventCode, id, photo);
      // Read again: the upload can take a while on venue Wi-Fi.
      const current = await savedMaps(eventCode);
      const map: PitMap = {
        id,
        path,
        title: cleanPitMapTitle(title, current),
        uploadedBy: userId,
        uploadedAt: new Date().toISOString(),
      };
      await writeMaps(eventCode, [...current, map]);
      return map;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: appSettingKey(PIT_MAPS_KEY) }),
  });
}

export function useRemovePitMap() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ eventCode, map }: { eventCode: string; map: PitMap }) => {
      const current = await savedMaps(eventCode);
      await writeMaps(eventCode, current.filter((m) => m.id !== map.id));
      // Only after the list stops pointing at it.
      await removePitMapObject(map.path);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: appSettingKey(PIT_MAPS_KEY) }),
  });
}
