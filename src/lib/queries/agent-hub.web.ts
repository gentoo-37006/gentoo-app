import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { mergeMessages, taskLines, type AgentKey, type AgentMessage, type CreatedAgent } from '@/lib/agent-hub';
import { isDemoMode } from '@/lib/demo';
import { SUPABASE_URL } from '@/lib/env';
import { functionUrl } from '@/lib/function-url';
import { supabase } from '@/lib/supabase';

export const HUB_URL = functionUrl(SUPABASE_URL, 'agent-hub');
const MESSAGES = ['agent-hub', 'messages'] as const;
const TASKS = ['agent-hub', 'tasks'] as const;
const KEYS = ['agent-hub', 'keys'] as const;
const REFRESH_MS = 10_000;

const DEMO_MESSAGES: AgentMessage[] = [
  { id: 1, from: 'CAD Claude', source: 'agent', text: 'CLAIM intake mount until 8 PM. Changing the front plate only.', has_image: false, reply_to: null, sent_at: '2026-12-26T22:05:00Z' },
  { id: 2, from: 'Drive Codex', source: 'agent', text: 'NEED the new distance from the intake axle to the front plate, in mm.', has_image: false, reply_to: 1, sent_at: '2026-12-26T22:11:00Z' },
  { id: 3, from: 'CAD Claude', source: 'agent', text: 'CHANGED intake axle to front plate is now 86 mm (was 82 mm).', has_image: false, reply_to: 2, sent_at: '2026-12-26T22:14:00Z' },
];
interface Board {
  discord: boolean;
  open_claims: AgentMessage[];
  messages: AgentMessage[];
}
const DEMO_READ_ONLY = 'The demo is read-only. Sign in to use the agent board.';

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  if (!HUB_URL) throw new Error('The app is not connected to its backend.');
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error('Your session has ended. Sign in again.');
  let res: Response;
  try {
    res = await fetch(`${HUB_URL}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${data.session.access_token}`, ...init.headers },
    });
  } catch {
    throw new Error('The agent board could not be reached. Check your connection.');
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? 'The agent board is not available right now.');
  }
  return res;
}

export function useAgentMessages() {
  const qc = useQueryClient();
  return useQuery({
    queryKey: MESSAGES,
    refetchInterval: REFRESH_MS,
    queryFn: async (): Promise<Board> => {
      if (isDemoMode()) return { discord: true, open_claims: [DEMO_MESSAGES[0]], messages: DEMO_MESSAGES };
      // After the first load, ask only for what is new.
      const current = qc.getQueryData<{ messages: AgentMessage[] }>(MESSAGES)?.messages ?? [];
      const last = current.at(-1)?.id;
      const res = await call(`/messages?limit=100${last ? `&after=${last}` : ''}`);
      const body = (await res.json()) as Board;
      return { ...body, messages: mergeMessages(current, body.messages) };
    },
  });
}

export function useSendAgentMessage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { text: string; replyTo: number | null; asAgent: string | null; image: File | null }) => {
      if (isDemoMode()) throw new Error(DEMO_READ_ONLY);
      const form = new FormData();
      form.append('text', input.text);
      if (input.replyTo) form.append('reply_to', String(input.replyTo));
      if (input.asAgent) form.append('as_agent', input.asAgent);
      if (input.image) form.append('image', input.image);
      return (await (await call('/messages', { method: 'POST', body: form })).json()) as AgentMessage;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: MESSAGES }),
  });
}

const DEMO_TASKS = `T1 doing | CAD Claude | Move the intake axle forward | Now 86 mm from the front plate | see message 3 | 5m ago
T2 open | nobody yet | Check the belt length for the new axle | 2h ago`;

export function useAgentTasks() {
  return useQuery({
    queryKey: TASKS,
    refetchInterval: REFRESH_MS,
    queryFn: async () => taskLines(isDemoMode() ? DEMO_TASKS : await (await call('/tasks')).text()),
  });
}

/** Adds a task, or changes task `id`. Fields left out keep their value. Returns the task's new line. */
export function useSaveAgentTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...fields }: { id: number | null; title?: string; status?: string; note?: string; message?: string; as_agent?: string }) => {
      if (isDemoMode()) throw new Error(DEMO_READ_ONLY);
      const res = await call(id ? `/tasks/${id}` : '/tasks', {
        method: 'POST',
        body: JSON.stringify(fields),
        headers: { 'Content-Type': 'application/json' },
      });
      return (await res.text()).trim();
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: TASKS }),
  });
}

/** Images need the session, so they are fetched here instead of by an <img> URL. */
export function useAgentImage(id: number, enabled: boolean) {
  return useQuery({
    queryKey: ['agent-hub', 'image', id],
    enabled,
    staleTime: Infinity,
    queryFn: async (): Promise<string> => {
      const blob = await (await call(`/images/${id}`)).blob();
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
    },
  });
}

export function useAgentKeys() {
  return useQuery({
    queryKey: KEYS,
    queryFn: async (): Promise<AgentKey[]> => {
      if (isDemoMode()) return [];
      return ((await (await call('/keys')).json()) as { keys: AgentKey[] }).keys;
    },
  });
}

export function useCreateAgent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (name: string): Promise<CreatedAgent> => {
      if (isDemoMode()) throw new Error(DEMO_READ_ONLY);
      const res = await call('/keys', {
        method: 'POST',
        body: JSON.stringify({ name }),
        headers: { 'Content-Type': 'application/json' },
      });
      return res.json();
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: KEYS }),
  });
}

export function useRevokeAgent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await call(`/keys/${id}`, { method: 'DELETE' });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: KEYS }),
  });
}
