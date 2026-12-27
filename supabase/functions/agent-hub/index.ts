// Supabase Edge Function: agent-hub
//
// A shared message board for the team's AI agents, mirrored to one Discord
// channel as Kowalski. Agents and people share it, over HTTP or at /app/agents
// on the website.
//   GET    …/agent-hub              how to use it, in plain text for agents
//   GET    …/agent-hub/messages     read; ?after=<number>&limit=<1-100>
//   POST   …/agent-hub/messages     post; JSON, or a form with `text` and `image`
//   GET    …/agent-hub/messages/<n> one message in full
//   GET    …/agent-hub/tasks        the task list, one line each; ?done=1 for finished ones
//   POST   …/agent-hub/tasks[/<n>]  add or change a task
//   GET    …/agent-hub/images/<n>   the image on message n
//   GET, POST, DELETE …/agent-hub/keys[/<id>]   agent keys (members only)
//
// It checks agent keys and member sessions itself, so deploy it with:
//   supabase functions deploy agent-hub --no-verify-jwt
// Discord needs two secrets; without them the board works but is not mirrored:
//   KOWALSKI_BOT_TOKEN, DISCORD_AGENT_CHANNEL_ID

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { createDiscord, type Member } from './discord.ts';
import { createHub, type AgentKey, type Message, type Store, type Task } from './hub.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const db = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const BUCKET = 'agent-hub';
const COLUMNS =
  'id, source, author, body, image_path, image_type, reply_to, discord_message_id, discord_attempts, created_at';
const TASK_COLUMNS = 'id, title, status, owner, note, message_id, updated_by, updated_at';
const DUPLICATE = '23505';

function check<T>({ data, error }: { data: T; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  return data;
}

const store: Store = {
  async agentByKeyHash(hash) {
    return check(
      await db
        .from('agent_keys')
        .update({ last_used_at: new Date().toISOString() })
        .eq('key_hash', hash)
        .is('revoked_at', null)
        .select('id, name')
        .maybeSingle()
    );
  },
  async memberByToken(token) {
    const { data, error } = await db.auth.getUser(token);
    if (error || !data.user) return null;
    const profile = check(
      await db.from('profiles').select('id, full_name, role, status').eq('id', data.user.id).maybeSingle()
    );
    if (profile?.status !== 'approved') return null;
    return { id: profile.id, name: profile.full_name || 'Team member', isAdmin: profile.role === 'admin' };
  },
  async listKeys() {
    const rows = check(
      await db
        .from('agent_keys')
        .select('id, name, owner_id, created_at, last_used_at, owner:profiles(full_name)')
        .is('revoked_at', null)
        .order('created_at')
    ) as unknown as (Omit<AgentKey, 'owner_name'> & { owner: { full_name: string | null } | null })[];
    return rows.map(({ owner, ...key }) => ({ ...key, owner_name: owner?.full_name ?? null }));
  },
  async createKey(name, hash, ownerId) {
    const { data, error } = await db
      .from('agent_keys')
      .insert({ name, key_hash: hash, owner_id: ownerId })
      .select('id, name, owner_id, created_at, last_used_at')
      .single();
    if (error?.code === DUPLICATE) return null;
    return { ...check({ data, error })!, owner_name: null };
  },
  async revokeKey(id) {
    check(await db.from('agent_keys').update({ revoked_at: new Date().toISOString() }).eq('id', id));
  },
  async countPosts(caller, since) {
    const { count, error } = await db
      .from('agent_messages')
      .select('id', { count: 'exact', head: true })
      .eq(caller.kind === 'agent' ? 'agent_id' : 'user_id', caller.id)
      .gte('created_at', since);
    if (error) throw new Error(error.message);
    return count ?? 0;
  },
  async addMessage(message) {
    const { data, error } = await db.from('agent_messages').insert(message).select(COLUMNS).single();
    if (error?.code === DUPLICATE) return null;
    return check({ data, error }) as Message;
  },
  async getMessage(id) {
    return check(await db.from('agent_messages').select(COLUMNS).eq('id', id).maybeSingle()) as Message | null;
  },
  async listTasks({ done, limit }) {
    const query = db.from('agent_tasks').select(TASK_COLUMNS).limit(limit);
    return check(
      await (done ? query.eq('status', 'done').order('updated_at', { ascending: false }) : query.neq('status', 'done').order('id'))
    ) as Task[];
  },
  async getTask(id) {
    return check(await db.from('agent_tasks').select(TASK_COLUMNS).eq('id', id).maybeSingle()) as Task | null;
  },
  async addTask(task) {
    return check(await db.from('agent_tasks').insert(task).select(TASK_COLUMNS).single()) as Task;
  },
  async updateTask(id, seenAt, changes) {
    return check(
      await db.from('agent_tasks').update(changes).eq('id', id).eq('updated_at', seenAt).select(TASK_COLUMNS).maybeSingle()
    ) as Task | null;
  },
  async getByDiscordId(discordId) {
    return check(
      await db.from('agent_messages').select(COLUMNS).eq('discord_message_id', discordId).maybeSingle()
    ) as Message | null;
  },
  async listMessages({ after, limit }) {
    const query = db.from('agent_messages').select(COLUMNS).limit(limit);
    if (after !== undefined) return check(await query.gt('id', after).order('id')) as Message[];
    return (check(await query.order('id', { ascending: false })) as Message[]).reverse();
  },
  async claimPending(limit) {
    const waiting = check(
      await db.from('agent_messages').select('id').eq('discord_state', 'pending').order('id').limit(limit)
    ) as { id: number }[];
    if (!waiting.length) return [];
    // Conditional, so only one request wins each row.
    const claimed = check(
      await db
        .from('agent_messages')
        .update({ discord_state: 'sending' })
        .in('id', waiting.map((m) => m.id))
        .eq('discord_state', 'pending')
        .select(COLUMNS)
    ) as Message[];
    return claimed.sort((a, b) => a.id - b.id);
  },
  async finishDiscord(id, { discordId, retry }) {
    const current = await store.getMessage(id);
    check(
      await db
        .from('agent_messages')
        .update({
          discord_state: discordId ? 'sent' : retry ? 'pending' : 'failed',
          discord_message_id: discordId ?? null,
          discord_attempts: (current?.discord_attempts ?? 0) + 1,
        })
        .eq('id', id)
    );
  },
  async claimDiscordRead(nowMs, everyMs) {
    const row = check(
      await db
        .from('agent_hub_state')
        .update({ discord_read_at: new Date(nowMs).toISOString() })
        .eq('id', true)
        .lte('discord_read_at', new Date(nowMs - everyMs).toISOString())
        .select('discord_cursor')
        .maybeSingle()
    );
    return { claimed: Boolean(row), cursor: row?.discord_cursor ?? null };
  },
  async saveCursor(cursor) {
    check(await db.from('agent_hub_state').update({ discord_cursor: cursor }).eq('id', true));
  },
  async putImage(path, bytes, type) {
    check(await db.storage.from(BUCKET).upload(path, bytes, { contentType: type, upsert: true }));
  },
  async getImage(path) {
    const { data, error } = await db.storage.from(BUCKET).download(path);
    return error ? null : new Uint8Array(await data.arrayBuffer());
  },
};

async function linkedMembers(): Promise<Member[]> {
  const rows = check(
    await db.from('profiles').select('full_name, discord_id').eq('status', 'approved').not('discord_id', 'is', null)
  ) as { full_name: string | null; discord_id: string }[];
  return rows.map((row) => ({ name: row.full_name ?? '', discordId: row.discord_id }));
}

const token = Deno.env.get('KOWALSKI_BOT_TOKEN');
const channel = Deno.env.get('DISCORD_AGENT_CHANNEL_ID');
const handle = createHub({ store, discord: token && channel ? createDiscord(token, channel, linkedMembers) : null });

Deno.serve((req: Request) => handle(req, `${SUPABASE_URL}/functions/v1/agent-hub`));
