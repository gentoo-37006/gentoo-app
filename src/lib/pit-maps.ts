import * as ImagePicker from 'expo-image-picker';
import { isDemoMode } from '@/lib/demo';
import { isLocalUri, type PickedPhoto } from '@/lib/part-photo';
import { supabase } from '@/lib/supabase';

/**
 * Pit maps: the pit layout and venue floor plan an event's hosts send out,
 * uploaded as pictures so everyone can find a team's pit from their phone.
 *
 * The list lives in app_settings under `pit_maps` as `{ eventCode, maps }`,
 * like the event agenda: tied to the event code so a newly synced event starts
 * empty, and on the realtime channel so an upload shows up on every phone.
 * The pictures themselves sit in a private bucket and are viewed through
 * short-lived signed URLs (see lib/part-photo.ts for why paths, not URLs, are
 * what gets stored).
 */

export const PIT_MAPS_KEY = 'pit_maps';
export const PIT_MAP_BUCKET = 'pit-maps';

/** More than a venue hands out; keeps one event from filling the bucket. */
export const MAX_PIT_MAPS = 8;
export const MAX_PIT_MAP_TITLE = 60;

const SIGNED_URL_TTL_SECONDS = 60 * 60;

/**
 * No cropping and light compression, unlike part photos: a map is read by
 * zooming in on small team numbers, so the whole sheet has to stay legible.
 */
const PICKER_OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  allowsEditing: false,
  quality: 0.85,
};

export type PitMap = {
  id: string;
  /** Object path in the bucket, or a local URI in demo mode. */
  path: string;
  title: string;
  uploadedBy: string | null;
  uploadedAt: string;
};

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null);

/** The maps saved in app_settings, dropping anything malformed instead of failing. */
export function parsePitMaps(value: unknown): PitMap[] {
  if (!Array.isArray(value)) return [];
  const maps: PitMap[] = [];
  const seen = new Set<string>();
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>;
    const id = text(r.id);
    const path = text(r.path);
    if (!id || !path || seen.has(id)) continue;
    seen.add(id);
    const uploadedAt =
      typeof r.uploadedAt === 'string' && !Number.isNaN(new Date(r.uploadedAt).getTime())
        ? new Date(r.uploadedAt).toISOString()
        : new Date(0).toISOString();
    maps.push({
      id,
      path,
      title: (text(r.title) ?? 'Pit map').slice(0, MAX_PIT_MAP_TITLE),
      uploadedBy: text(r.uploadedBy),
      uploadedAt,
    });
  }
  return maps;
}

/** Maps stored for one event; another event's maps read as empty. */
export function pitMapsForEvent(value: unknown, eventCode: string): PitMap[] {
  if (!eventCode || !value || typeof value !== 'object') return [];
  const v = value as Record<string, unknown>;
  if (v.eventCode !== eventCode) return [];
  return parsePitMaps(v.maps);
}

/** "Pit map", then "Pit map 2", … for an upload nobody has named. */
export function defaultPitMapTitle(existing: PitMap[]): string {
  const taken = new Set(existing.map((m) => m.title.toLowerCase()));
  if (!taken.has('pit map')) return 'Pit map';
  for (let n = 2; ; n++) {
    if (!taken.has(`pit map ${n}`)) return `Pit map ${n}`;
  }
}

export function cleanPitMapTitle(title: string, existing: PitMap[]): string {
  return title.trim().replace(/\s+/g, ' ').slice(0, MAX_PIT_MAP_TITLE) || defaultPitMapTitle(existing);
}

/** `<eventCode>/<id>.<ext>`: one folder per event, a new object per upload. */
export function pitMapPath(eventCode: string, id: string, mimeType: string): string {
  const folder = eventCode.replace(/[^a-z0-9_-]/gi, '') || 'event';
  const extension = mimeType.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'jpg';
  return `${folder}/${id}.${extension}`;
}

/** Members remove their own uploads; admins remove any. */
export function canRemovePitMap(map: PitMap, userId: string | undefined, isAdmin: boolean): boolean {
  return isAdmin || (!!userId && map.uploadedBy === userId);
}

export function newPitMapId(now = Date.now(), random = Math.random()): string {
  return `${now.toString(36)}${Math.floor(random * 36 ** 6).toString(36).padStart(6, '0')}`;
}

function asPicked(result: ImagePicker.ImagePickerResult): PickedPhoto | null {
  if (result.canceled || !result.assets[0]) return null;
  const asset = result.assets[0];
  return { uri: asset.uri, mimeType: asset.mimeType ?? 'image/jpeg' };
}

export async function pickPitMapFromLibrary(): Promise<PickedPhoto | null> {
  return asPicked(await ImagePicker.launchImageLibraryAsync(PICKER_OPTIONS));
}

export async function photographPitMap(): Promise<PickedPhoto | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) throw new Error('Camera permission is required to take a photo.');
  return asPicked(await ImagePicker.launchCameraAsync(PICKER_OPTIONS));
}

/** Upload and return the stored path (the local URI in demo mode, which has no bucket). */
export async function uploadPitMap(eventCode: string, id: string, photo: PickedPhoto): Promise<string> {
  if (isDemoMode()) return photo.uri;
  // An ArrayBuffer, not a Blob: see uploadPartPhoto.
  const response = await fetch(photo.uri);
  const bytes = await response.arrayBuffer();
  const path = pitMapPath(eventCode, id, photo.mimeType);
  const { error } = await supabase.storage
    .from(PIT_MAP_BUCKET)
    .upload(path, bytes, { contentType: photo.mimeType, upsert: true });
  if (error) throw error;
  return path;
}

export async function signedPitMapUrl(path: string): Promise<string | null> {
  if (isLocalUri(path)) return path;
  const { data, error } = await supabase.storage.from(PIT_MAP_BUCKET).createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
  if (error) return null;
  return data?.signedUrl ?? null;
}

/** Best-effort cleanup once the list no longer points at the object. */
export async function removePitMapObject(path: string): Promise<void> {
  if (isLocalUri(path)) return;
  await supabase.storage.from(PIT_MAP_BUCKET).remove([path]);
}
