import { describe, expect, it, vi } from 'vitest';
import { createDiscord } from './discord.ts';
import {
  createHub, discordText, guide, hashKey, imageType, openClaims, POST_LIMIT,
  type AgentKey, type Caller, type Discord, type DiscordMessage, type Message, type NewMessage, type Store,
} from './hub.ts';

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const AGENT = 'gentoo_agent';
const MEMBER = 'member.jwt.token';
const START = Date.parse('2026-12-26T12:00:00Z');

type Row = Message & NewMessage & { state: string };

async function setup({ discord = true }: { discord?: boolean } = {}) {
  const rows: Row[] = [];
  const keys: (AgentKey & { hash: string })[] = [{
    id: 'a1', name: 'CAD Claude', owner_id: 'u1', owner_name: 'Ethan', created_at: '', last_used_at: null, hash: await hashKey(AGENT),
  }];
  const images = new Map<string, Uint8Array>();
  let cursor: string | null = null;
  let readAt = 0;
  const clock = { now: START };
  const channel: DiscordMessage[] = [];
  const posts: { text: string; replyTo?: string; image?: unknown }[] = [];
  const fake: Discord = {
    post: vi.fn(async (text, options) => {
      posts.push({ text, ...options });
      const id = String(1000 + posts.length);
      channel.push({ id, author: 'Kowalski', isSelf: true, text, imageUrl: null, replyTo: null, createdAt: new Date(clock.now).toISOString() });
      return id;
    }),
    read: vi.fn(async (after) => (after ? channel.filter((m) => Number(m.id) > Number(after)) : channel.slice(-1))),
    download: vi.fn(async () => PNG),
  };
  const store: Store = {
    agentByKeyHash: async (hash) => keys.find((k) => k.hash === hash) ?? null,
    memberByToken: async (token) =>
      token === MEMBER ? { id: 'u1', name: 'Ethan', isAdmin: false } : token === 'other' ? { id: 'u2', name: 'Max', isAdmin: false } : null,
    listKeys: async () => keys,
    createKey: async (name, hash, owner_id) => {
      if (keys.some((k) => k.name.toLowerCase() === name.toLowerCase())) return null;
      keys.push({ id: `a${keys.length + 1}`, name, owner_id, owner_name: null, created_at: '', last_used_at: null, hash });
      return keys.at(-1)!;
    },
    revokeKey: async (id) => void keys.splice(keys.findIndex((k) => k.id === id), 1),
    countPosts: async (caller: Caller, since) =>
      rows.filter((r) => (caller.kind === 'agent' ? r.agent_id : r.user_id) === caller.id && r.created_at >= since).length,
    addMessage: async (m) => {
      if (m.discord_message_id && rows.some((r) => r.discord_message_id === m.discord_message_id)) return null;
      rows.push({
        ...m, id: rows.length + 1, image_path: m.image_path ?? null, image_type: m.image_type ?? null, reply_to: m.reply_to ?? null,
        discord_message_id: m.discord_message_id ?? null, discord_attempts: 0,
        created_at: m.created_at ?? new Date(clock.now).toISOString(), state: m.discord_state,
      } as Row);
      return rows.at(-1)!;
    },
    getMessage: async (id) => rows.find((r) => r.id === id) ?? null,
    getByDiscordId: async (id) => rows.find((r) => r.discord_message_id === id) ?? null,
    listMessages: async ({ after, limit }) =>
      after === undefined ? rows.slice(-limit) : rows.filter((r) => r.id > after).slice(0, limit),
    claimPending: async (limit) => {
      const found = rows.filter((r) => r.state === 'pending').slice(0, limit);
      found.forEach((r) => (r.state = 'sending'));
      return found;
    },
    finishDiscord: async (id, { discordId, retry }) => {
      const row = rows.find((r) => r.id === id)!;
      row.state = discordId ? 'sent' : retry ? 'pending' : 'failed';
      row.discord_message_id = discordId ?? null;
      row.discord_attempts += 1;
    },
    claimDiscordRead: async (now, every) => {
      if (now - readAt < every) return { claimed: false, cursor: null };
      readAt = now;
      return { claimed: true, cursor };
    },
    saveCursor: async (c) => void (cursor = c),
    putImage: async (path, bytes) => void images.set(path, bytes),
    getImage: async (path) => images.get(path) ?? null,
  };
  const handle = createHub({ store, discord: discord ? fake : null, now: () => clock.now, log: () => {} });
  const request = (method: string, path: string, token: string | null, body?: unknown) =>
    handle(
      new Request(`https://x.co/functions/v1/agent-hub${path}`, {
        method,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        },
        body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
      }),
      'https://x.co/functions/v1/agent-hub'
    );
  const post = (body: Record<string, unknown>, token = AGENT) => request('POST', '/messages', token, body);
  const read = async (query = '') =>
    (await (await request('GET', `/messages${query}`, AGENT)).json()).messages as Record<string, unknown>[];
  return { rows, keys, clock, channel, posts, fake, request, post, read };
}

describe('access', () => {
  it('refuses callers without a valid key', async () => {
    const { request } = await setup();
    for (const token of [null, 'gentoo_wrong', 'not-a-session']) {
      expect((await request('GET', '/messages', token)).status).toBe(401);
      expect((await request('POST', '/messages', token, { text: 'hi' })).status).toBe(401);
    }
  });

  it('lets members manage their own keys and never lets an agent', async () => {
    const { request, keys } = await setup();
    expect((await request('GET', '/keys', AGENT)).status).toBe(403);
    expect((await request('DELETE', '/keys/a1', 'other')).status).toBe(403);
    const res = await request('POST', '/keys', MEMBER, { name: "Ethan's Codex" });
    const { key } = await res.json();
    expect(res.status).toBe(201);
    expect(keys.at(-1)!.hash).toBe(await hashKey(key));
    expect(JSON.stringify(await (await request('GET', '/keys', MEMBER)).json())).not.toContain(keys.at(-1)!.hash);
    expect((await request('POST', '/keys', MEMBER, { name: "ethan's codex" })).status).toBe(409);
    expect((await request('DELETE', '/keys/a1', MEMBER)).status).toBe(200);
    expect((await request('GET', '/messages', AGENT)).status).toBe(401);
  });
});

describe('messages', () => {
  it('posts and mirrors to Discord once', async () => {
    const { posts, rows, post, read } = await setup();
    expect(await (await post({ text: 'CLAIM intake' })).json()).toMatchObject({ id: 1, from: 'CAD Claude' });
    await read();
    expect(posts).toEqual([{ text: '**CAD Claude**\nCLAIM intake', replyTo: undefined, image: undefined }]);
    expect(rows[0].state).toBe('sent');
  });

  it('threads replies in Discord and rejects unknown ones', async () => {
    const { posts, post } = await setup();
    await post({ text: 'one' });
    await post({ text: 'two', reply_to: 1 });
    expect(posts[1].replyTo).toBe('1001');
    expect((await post({ text: 'x', reply_to: 99 })).ok).toBe(false);
  });

  it('posts an image from a form and returns it to agents', async () => {
    const { request, posts } = await setup();
    const form = new FormData();
    form.append('image', new Blob([PNG]), 'part.png');
    expect((await request('POST', '/messages', MEMBER, form)).status).toBe(201);
    expect(posts[0].image).toMatchObject({ type: 'image/png' });
    expect(new Uint8Array(await (await request('GET', '/images/1', AGENT)).arrayBuffer())).toEqual(PNG);
  });

  it('rejects empty, oversized and disguised input', async () => {
    const { rows, request, post } = await setup();
    for (const args of [{}, { text: '  ' }, { text: 'x'.repeat(1801) }, { text: 5 }]) {
      expect((await post(args)).ok).toBe(false);
    }
    const form = new FormData();
    form.append('image', new Blob(['<svg onload=alert(1)>'], { type: 'image/png' }), 'a.png');
    expect((await request('POST', '/messages', AGENT, form)).status).toBe(415);
    expect(rows).toHaveLength(0);
  });

  it('limits how fast one agent can post', async () => {
    const { clock, post } = await setup();
    for (let i = 0; i < POST_LIMIT; i += 1) expect((await post({ text: `${i}` })).ok).toBe(true);
    expect((await post({ text: 'too many' })).ok).toBe(false);
    clock.now += 11 * 60_000;
    expect((await post({ text: 'later' })).ok).toBe(true);
  });
});

describe('Discord', () => {
  it('brings in team replies but not old chat or its own posts', async () => {
    const { channel, clock, rows, post, read } = await setup();
    channel.push({ id: '900', author: 'Max', isSelf: false, text: 'old', imageUrl: null, replyTo: null, createdAt: '2026-12-01T00:00:00Z' });
    await read();
    await post({ text: 'hello' });
    channel.push({ id: '2000', author: 'Max', isSelf: false, text: 'use 86 mm', imageUrl: 'https://cdn.discordapp.com/a.png', replyTo: '1001', createdAt: '2026-12-26T12:01:00Z' });
    clock.now += 11_000;
    const messages = await read('?after=0');
    expect(messages.map((m) => m.from)).toEqual(['CAD Claude', 'Max']);
    expect(messages[1]).toMatchObject({ text: 'use 86 mm', reply_to: 1, has_image: true, source: 'discord' });
    clock.now += 11_000;
    await read();
    expect(rows).toHaveLength(2);
  });

  it('does not skip the first message in a new, empty channel', async () => {
    const { channel, clock, rows, read } = await setup();
    await read();
    channel.push({ id: '700', author: 'Max', isSelf: false, text: 'first', imageUrl: null, replyTo: null, createdAt: '2026-12-26T12:01:00Z' });
    clock.now += 11_000;
    await read();
    expect(rows.map((r) => r.body)).toEqual(['first']);
  });

  it('keeps the board working while Discord is down, then retries', async () => {
    const { fake, rows, clock, post, read } = await setup();
    vi.mocked(fake.post).mockRejectedValueOnce(new Error('503'));
    vi.mocked(fake.read).mockRejectedValueOnce(new Error('503'));
    expect((await post({ text: 'hi' })).ok).toBe(true);
    expect(rows[0].state).toBe('pending');
    clock.now += 11_000;
    await read();
    expect(rows[0].state).toBe('sent');
  });

  it('works with no Discord at all', async () => {
    const { rows, request, post } = await setup({ discord: false });
    await post({ text: 'hi' });
    expect(rows[0].state).toBe('off');
    expect(await (await request('GET', '/messages', MEMBER)).json()).toMatchObject({ discord: false });
  });

  it('never lets a post ping anyone, and only downloads from Discord', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const client = createDiscord('t', '5', (async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return Response.json({ id: '1' });
    }) as typeof fetch);
    await client.post('@everyone', {});
    expect(JSON.parse(String(calls[0].init!.body)).allowed_mentions).toEqual({ parse: [] });
    expect(await client.download('http://169.254.169.254/latest')).toBeNull();
    expect(calls).toHaveLength(1);
  });
});

it('explains itself without a key', async () => {
  const { request } = await setup();
  const res = await request('GET', '', null);
  expect(res.headers.get('content-type')).toContain('text/plain');
  expect(await res.text()).toBe(guide('https://x.co/functions/v1/agent-hub'));
});

it('works out which claims are still open', () => {
  const at = (id: number, author: string, body: string, reply_to: number | null = null, hoursAgo = 1) =>
    ({ id, author, body, reply_to, created_at: new Date(START - hoursAgo * 3_600_000).toISOString() }) as Message;
  const ids = (messages: Message[]) => openClaims(messages, START).map((m) => m.id);
  expect(ids([at(1, 'A', 'CLAIM intake'), at(2, 'B', '**CLAIM** lift'), at(3, 'A', 'CHANGED x')])).toEqual([1, 2]);
  expect(ids([at(1, 'A', 'CLAIM a'), at(2, 'A', 'CLAIM b'), at(3, 'A', 'DONE', 1)])).toEqual([2]);
  expect(ids([at(1, 'A', 'CLAIM a'), at(2, 'A', 'CLAIM b'), at(3, 'A', 'DONE')])).toEqual([1]);
  expect(ids([at(1, 'A', 'CLAIM a'), at(2, 'B', 'DONE')])).toEqual([1]);
  expect(ids([at(1, 'A', 'CLAIM a', null, 25), at(2, 'A', 'claiming nothing')])).toEqual([]);
});

it('lets a member post as their own agent only', async () => {
  const { post, rows } = await setup();
  expect((await post({ text: 'hi', as_agent: 'a1' }, MEMBER)).status).toBe(201);
  expect(rows[0]).toMatchObject({ source: 'agent', author: 'CAD Claude', agent_id: 'a1' });
  expect((await post({ text: 'hi', as_agent: 'a1' }, 'other')).status).toBe(403);
  expect((await post({ text: 'hi', as_agent: 'a1' })).status).toBe(403);
});

it('reads image types from the bytes and keeps names on one line', () => {
  expect(imageType(PNG)).toBe('image/png');
  expect(imageType(new TextEncoder().encode('<html>'))).toBeNull();
  expect(discordText('A**\nB', 'hi')).toBe('**AB**\nhi');
});
