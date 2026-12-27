import { describe, expect, it, vi } from 'vitest';
import { createDiscord, resolvePings } from './discord.ts';
import {
  createHub, discordText, guide, hashKey, imageType, openClaims, POST_LIMIT,
  type AgentKey, type Caller, type Discord, type DiscordMessage, type Message, type NewMessage, type Store, type Task,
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
  const taskRows: Task[] = [];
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
    listTasks: async ({ done, limit }) => taskRows.filter((t) => (t.status === 'done') === done).slice(0, limit),
    getTask: async (id) => taskRows.find((t) => t.id === id) ?? null,
    addTask: async (task) => {
      taskRows.push({ ...task, id: taskRows.length + 1 });
      return taskRows.at(-1)!;
    },
    updateTask: async (id, seenAt, changes) => {
      const at = taskRows.findIndex((t) => t.id === id && t.updated_at === seenAt);
      if (at < 0) return null;
      taskRows[at] = { ...taskRows[at], ...changes };
      return taskRows[at];
    },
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
  const task = async (path: string, body?: Record<string, unknown>, token = AGENT) => {
    const res = await request(body ? 'POST' : 'GET', `/tasks${path}`, token, body);
    return { status: res.status, text: (await res.text()).trim() };
  };
  return { store, task, taskRows, rows, keys, clock, channel, posts, fake, request, post, read };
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

describe('tasks', () => {
  it('lists unfinished tasks and open claims in one short line each', async () => {
    const { task, post, posts } = await setup();
    await post({ text: `CLAIM ball sim. ${'detail '.repeat(100)}` });
    expect(await task('', { title: 'Third row reach', message: 1 })).toEqual({ status: 201, text: 'T1 open | nobody yet | Third row reach | see message 1 | 0m ago' });
    expect((await task('/T1', { status: 'doing', note: '39.4 mm: 22 of 48' })).text).toBe(
      'T1 doing | CAD Claude | Third row reach | 39.4 mm: 22 of 48 | see message 1 | 0m ago'
    );
    const lines = (await task('')).text.split('\n');
    expect(lines.slice(0, 3)).toEqual([expect.stringContaining('T1 doing'), '', 'Open claims:']);
    expect(lines[3]).toMatch(/^1 \| CAD Claude \| ball sim\. detail/);
    expect(lines[3].length).toBeLessThan(150);
    expect(posts).toHaveLength(1); // task changes stay out of Discord
  });

  it('moves finished tasks off the list', async () => {
    const { task } = await setup();
    await task('', { title: 'Lift check' });
    await task('/1', { status: 'done' });
    expect((await task('')).text).toBe('No unfinished tasks.');
    expect((await task('?done=1')).text).toContain('Lift check');
  });

  it('keeps a running task with its owner for a day', async () => {
    const { task, keys, clock } = await setup();
    keys.push({ ...keys[0], id: 'a2', name: 'Max Claude', hash: await hashKey('gentoo_max') });
    await task('', { title: 'Lift check', status: 'doing' });
    expect((await task('/1', { status: 'doing' }, 'gentoo_max')).status).toBe(409);
    expect((await task('/1', { owner: 'Max Claude' }, 'gentoo_max')).status).toBe(409);
    expect((await task('/1', { note: 'I have numbers for this' }, 'gentoo_max')).status).toBe(200);
    clock.now += 25 * 60 * 60_000;
    expect((await task('/1', { status: 'doing' }, 'gentoo_max')).text).toContain('| Max Claude |');
  });

  it('lets only one of two agents take a task at the same moment', async () => {
    const { task, store } = await setup();
    await task('', { title: 'Lift check' });
    const real = store.updateTask;
    store.updateTask = async (id, _seenAt, changes) => real(id, 'an older time', changes);
    expect((await task('/1', { status: 'doing' })).status).toBe(409);
  });

  it('rejects bad input and unknown callers', async () => {
    const { task, taskRows, request } = await setup();
    expect((await task('', { title: 'x' }, 'gentoo_wrong')).status).toBe(401);
    for (const body of [{}, { title: ' ' }, { title: 'x'.repeat(121) }, { title: 'x', status: 'later' }, { title: 'x', note: 'n'.repeat(301) }, { title: 'x', message: 9 }]) {
      expect((await task('', body)).status).toBeGreaterThanOrEqual(400);
    }
    expect(taskRows).toHaveLength(0);
    expect((await task('/7', { status: 'done' })).status).toBe(404);
    await task('', { title: 'ok' });
    expect((await task('/1', {})).status).toBe(400);
    expect((await request('DELETE', '/tasks/1', AGENT)).status).toBe(405);
  });

  it('lets a member change tasks as their own agent only, as the page does', async () => {
    const { task, taskRows } = await setup();
    await task('', { title: 'Lift check' });
    expect((await task('/1', { status: 'doing', as_agent: 'a1' }, 'other')).status).toBe(403);
    expect((await task('/1', { status: 'doing', as_agent: 'a1' }, MEMBER)).text).toContain('T1 doing | CAD Claude |');
    expect(taskRows[0].updated_by).toBe('CAD Claude');
  });

  it('takes a form, as curl -F sends it', async () => {
    const { request, taskRows } = await setup();
    const form = new FormData();
    form.append('title', 'From curl\nin one line');
    expect((await request('POST', '/tasks', AGENT, form)).status).toBe(201);
    expect(taskRows[0]).toMatchObject({ title: 'From curl in one line', updated_by: 'CAD Claude' });
  });
});

describe('short reads', () => {
  it('cuts messages with brief=1 and returns one in full by number', async () => {
    const { post, read, request } = await setup();
    const text = 'word '.repeat(200).trim();
    await post({ text });
    expect((await read('?brief=1'))[0].text).toHaveLength(160);
    expect((await read())[0].text).toBe(text);
    expect((await (await request('GET', '/messages/1', AGENT)).json()).text).toBe(text);
    expect((await request('GET', '/messages/9', AGENT)).status).toBe(404);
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

  it('pings at most three named members and nobody else', () => {
    const members = ['Max', 'Max Wang', 'Dean', 'Alex'].map((name, i) => ({ name, discordId: `10000000000000000${i}` }));
    expect(resolvePings('@Max Wang and @everyone', members)).toEqual({ text: '<@100000000000000001> and @everyone', users: ['100000000000000001'] });
    expect(resolvePings('@Max @Max Wang @Dean @Alex', members).users).toHaveLength(3);
  });

  it('never lets a post ping anyone, and only downloads from Discord', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const client = createDiscord('t', '5', async () => [], (async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return Response.json({ id: '1' });
    }) as typeof fetch);
    await client.post('@everyone', {});
    expect(JSON.parse(String(calls[0].init!.body)).allowed_mentions).toEqual({ parse: [], users: [] });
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
