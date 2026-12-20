import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { demoAppSetting, demoSetAppSetting, isDemoMode } from '@/lib/demo';
import type { AppSetting } from '@/lib/types';
import { eventSeason } from '@/lib/ftcscout-event';

export const ACTIVE_EVENT_KEY = 'active_event';

export function appSettingKey(key: string) {
  return ['app_settings', key] as const;
}

/** Event the app is scoped to; '' until an event has been synced. */
export async function activeEventCode(): Promise<string> {
  return (await activeEventIdentity()).code;
}

export async function activeEventIdentity(): Promise<{ code: string; season: number }> {
  if (isDemoMode()) return { code: '', season: 0 };
  const { data, error } = await supabase
    .from('app_settings')
    .select('value')
    .eq('key', ACTIVE_EVENT_KEY)
    .maybeSingle();
  if (error) throw error;
  const code = typeof data?.value?.eventCode === 'string' ? data.value.eventCode.trim() : '';
  return { code, season: code ? eventSeason(data?.value, new Date()) : 0 };
}

export function useAppSetting(key: string, { enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: appSettingKey(key),
    enabled,
    queryFn: async (): Promise<AppSetting | null> => {
      if (isDemoMode()) return demoAppSetting(key);
      // Settings can gate the startup route, so an offline request must settle.
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10_000);
      try {
        const { data, error } = await supabase
          .from('app_settings')
          .select('*')
          .eq('key', key)
          .abortSignal(controller.signal)
          .maybeSingle();
        if (error) throw error;
        return data as AppSetting | null;
      } finally {
        clearTimeout(timeout);
      }
    },
  });
}

export function useSetAppSetting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ key, value }: { key: string; value: Record<string, unknown> }) => {
      if (isDemoMode()) return demoSetAppSetting(key, value);
      const { error } = await supabase
        .from('app_settings')
        .upsert({ key, value, updated_at: new Date().toISOString() });
      if (error) throw error;
    },
    onSuccess: (_, { key }) => {
      qc.invalidateQueries({ queryKey: appSettingKey(key) });
    },
  });
}
