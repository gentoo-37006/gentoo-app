import { eventSeason } from '@/lib/ftcscout-event';
import { useFTCScoutEvent } from '@/lib/queries/ftcscout-live';
import { ACTIVE_EVENT_KEY, useAppSetting } from '@/lib/queries/settings';
import { useNow } from '@/lib/use-now';

export function useActiveEventSetting() {
  const setting = useAppSetting(ACTIVE_EVENT_KEY);
  const value = setting.data?.value;
  const code = typeof value?.eventCode === 'string' ? value.eventCode.trim() : '';
  const now = useNow();
  const season = eventSeason(value, new Date(now));
  const lastSynced = typeof value?.last_synced === 'string' ? value.last_synced : null;
  return { setting, code, season, lastSynced };
}

/** The synced active event, with FTC Scout's details for it. */
export function useActiveEvent() {
  const active = useActiveEventSetting();
  const event = useFTCScoutEvent(active.code, active.season);
  return { ...active, event };
}
