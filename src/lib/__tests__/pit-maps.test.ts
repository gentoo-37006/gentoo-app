import { describe, expect, it, vi } from 'vitest';

// pit-maps pulls in expo-image-picker and the Supabase client; only the pure
// list/path logic is under test here.
vi.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: vi.fn(),
  launchCameraAsync: vi.fn(),
  requestCameraPermissionsAsync: vi.fn(),
}));
vi.mock('@/lib/supabase', () => ({ supabase: { storage: { from: vi.fn() } } }));
vi.mock('@/lib/demo', () => ({ isDemoMode: () => false }));

const {
  MAX_PIT_MAP_TITLE,
  canRemovePitMap,
  cleanPitMapTitle,
  defaultPitMapTitle,
  newPitMapId,
  parsePitMaps,
  pitMapPath,
  pitMapsForEvent,
} = await import('@/lib/pit-maps');

const map = (over: Record<string, unknown> = {}) => ({
  id: 'a',
  path: 'EVT/a.png',
  title: 'Pit layout',
  uploadedBy: 'user-1',
  uploadedAt: '2026-12-12T14:00:00.000Z',
  ...over,
});

describe('parsePitMaps', () => {
  it('keeps well-formed maps in upload order', () => {
    const maps = parsePitMaps([map(), map({ id: 'b', title: 'Floor plan' })]);
    expect(maps.map((m) => m.title)).toEqual(['Pit layout', 'Floor plan']);
  });

  it('drops entries without an id or a path instead of failing', () => {
    expect(parsePitMaps([null, 'x', {}, map({ id: '' }), map({ path: 5 }), map()])).toHaveLength(1);
  });

  it('drops a repeated id, which would break list keys', () => {
    expect(parsePitMaps([map(), map({ title: 'Again' })])).toHaveLength(1);
  });

  it('names an untitled map and tolerates a bad date', () => {
    const [parsed] = parsePitMaps([map({ title: '  ', uploadedAt: 'never', uploadedBy: 7 })]);
    expect(parsed.title).toBe('Pit map');
    expect(parsed.uploadedBy).toBeNull();
    expect(parsed.uploadedAt).toBe(new Date(0).toISOString());
  });

  it('reads anything that is not a list as empty', () => {
    expect(parsePitMaps(undefined)).toEqual([]);
    expect(parsePitMaps({ a: 1 })).toEqual([]);
  });
});

describe('pitMapsForEvent', () => {
  it('returns the maps saved for this event', () => {
    expect(pitMapsForEvent({ eventCode: 'EVT', maps: [map()] }, 'EVT')).toHaveLength(1);
  });

  it("reads another event's maps as empty, so a new event starts clean", () => {
    expect(pitMapsForEvent({ eventCode: 'OLD', maps: [map()] }, 'EVT')).toEqual([]);
  });

  it('is empty with no event or no saved value', () => {
    expect(pitMapsForEvent({ eventCode: '', maps: [map()] }, '')).toEqual([]);
    expect(pitMapsForEvent(null, 'EVT')).toEqual([]);
  });
});

describe('titles', () => {
  it('numbers default titles past the ones already used', () => {
    expect(defaultPitMapTitle([])).toBe('Pit map');
    expect(defaultPitMapTitle([map({ title: 'pit MAP' })])).toBe('Pit map 2');
    expect(defaultPitMapTitle([map({ title: 'Pit map' }), map({ title: 'Pit map 2' })])).toBe('Pit map 3');
  });

  it('tidies a typed title and falls back when it is blank', () => {
    expect(cleanPitMapTitle('  Floor   plan ', [])).toBe('Floor plan');
    expect(cleanPitMapTitle('   ', [])).toBe('Pit map');
    expect(cleanPitMapTitle('x'.repeat(200), [])).toHaveLength(MAX_PIT_MAP_TITLE);
  });
});

describe('pitMapPath', () => {
  it('files a map under its event with the type as extension', () => {
    expect(pitMapPath('CAONHUQ', 'abc', 'image/png')).toBe('CAONHUQ/abc.png');
  });

  it('keeps anything unsafe out of the path', () => {
    expect(pitMapPath('../EVT 1', 'abc', 'image/jpeg;charset=binary')).toBe('EVT1/abc.jpegcharsetbinary');
    expect(pitMapPath('', 'abc', '')).toBe('event/abc.jpg');
  });
});

describe('canRemovePitMap', () => {
  it('lets the uploader and admins remove a map, and nobody else', () => {
    expect(canRemovePitMap(map(), 'user-1', false)).toBe(true);
    expect(canRemovePitMap(map(), 'user-2', false)).toBe(false);
    expect(canRemovePitMap(map(), 'user-2', true)).toBe(true);
    expect(canRemovePitMap(map({ uploadedBy: null }), undefined, false)).toBe(false);
  });
});

describe('newPitMapId', () => {
  it('is safe in a path and differs between uploads', () => {
    expect(newPitMapId(1000, 0.5)).toMatch(/^[a-z0-9]+$/);
    expect(newPitMapId(1000, 0.1)).not.toBe(newPitMapId(1000, 0.2));
    expect(newPitMapId(1000, 0.1)).not.toBe(newPitMapId(1001, 0.1));
  });
});
