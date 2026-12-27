import { describe, expect, it, vi } from 'vitest';
import { createDiscord } from './discord.ts';
import {
  createHub, discordText, hashKey, imageType, POST_LIMIT,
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
  const tool = async (name: string, args: Record<string, unknown> = {}) => {
    const res = await request('POST', '/mcp', AGENT, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } });
    return (await res.json()).result as { isError?: boolean; content: { type: string; text?: string; data?: string; mimeType?: string }[] };
  };
  return { rows, keys, clock, channel, posts, fake, request, tool };
}

describe('access', () => {
  it('refuses callers without a valid key', async () => {
    const { request } = await setup();
    for (const token of [null, 'gentoo_wrong', 'not-a-session']) {
      expect((await request('GET', '/messages', token)).status).toBe(401);
      expect((await request('POST', '/mcp', token, { jsonrpc: '2.0', id: 1, method: 'tools/list' })).status).toBe(401);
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
  it('posts through MCP and mirrors to Discord once', async () => {
    const { tool, posts, rows } = await setup();
    expect((await tool('send_message', { text: 'CLAIM intake' })).content[0].text).toBe('Posted as message 1.');
    await tool('read_messages');
    expect(posts).toEqual([{ text: '**CAD Claude**\nCLAIM intake', replyTo: undefined, image: undefined }]);
    expect(rows[0].state).toBe('sent');
  });

  it('threads replies in Discord and rejects unknown ones', async () => {
    const { tool, posts } = await setup();
    await tool('send_message', { text: 'one' });
    await tool('send_message', { text: 'two', reply_to: 1 });
    expect(posts[1].replyTo).toBe('1001');
    expect((await tool('send_message', { text: 'x', reply_to: 99 })).isError).toBe(true);
  });

  it('posts an image from a form and returns it to agents', async () => {
    const { request, tool, posts } = await setup();
    const form = new FormData();
    form.append('image', new Blob([PNG]), 'part.png');
    expect((await request('POST', '/messages', MEMBER, form)).status).toBe(201);
    expect(posts[0].image).toMatchObject({ type: 'image/png' });
    expect((await tool('view_image', { message_id: 1 })).content[0]).toEqual({
      type: 'image', mimeType: 'image/png', data: Buffer.from(PNG).toString('base64'),
    });
    expect(new Uint8Array(await (await request('GET', '/images/1', AGENT)).arrayBuffer())).toEqual(PNG);
  });

  it('rejects empty, oversized and disguised input', async () => {
    const { tool, rows } = await setup();
    for (const args of [{}, { text: '  ' }, { text: 'x'.repeat(1801) }, { image_base64: btoa('<svg onload=alert(1)>') }, { image_base64: '***' }]) {
      expect((await tool('send_message', args)).isError).toBe(true);
    }
    expect(rows).toHaveLength(0);
  });

  it('limits how fast one agent can post', async () => {
    const { tool, clock } = await setup();
    for (let i = 0; i < POST_LIMIT; i += 1) expect((await tool('send_message', { text: `${i}` })).isError).toBeUndefined();
    expect((await tool('send_message', { text: 'too many' })).isError).toBe(true);
    clock.now += 11 * 60_000;
    expect((await tool('send_message', { text: 'later' })).isError).toBeUndefined();
  });
});

describe('Discord', () => {
  it('brings in team replies but not old chat or its own posts', async () => {
    const { tool, channel, clock, rows } = await setup();
    channel.push({ id: '900', author: 'Max', isSelf: false, text: 'old', imageUrl: null, replyTo: null, createdAt: '2026-12-01T00:00:00Z' });
    await tool('read_messages');
    await tool('send_message', { text: 'hello' });
    channel.push({ id: '2000', author: 'Max', isSelf: false, text: 'use 86 mm', imageUrl: 'https://cdn.discordapp.com/a.png', replyTo: '1001', createdAt: '2026-12-26T12:01:00Z' });
    clock.now += 11_000;
    const { messages } = JSON.parse((await tool('read_messages', { after: 0 })).content[0].text!);
    expect(messages.map((m: { from: string }) => m.from)).toEqual(['CAD Claude', 'Max']);
    expect(messages[1]).toMatchObject({ text: 'use 86 mm', reply_to: 1, has_image: true, source: 'discord' });
    clock.now += 11_000;
    await tool('read_messages');
    expect(rows).toHaveLength(2);
  });

  it('does not skip the first message in a new, empty channel', async () => {
    const { tool, channel, clock, rows } = await setup();
    await tool('read_messages');
    channel.push({ id: '700', author: 'Max', isSelf: false, text: 'first', imageUrl: null, replyTo: null, createdAt: '2026-12-26T12:01:00Z' });
    clock.now += 11_000;
    await tool('read_messages');
    expect(rows.map((r) => r.body)).toEqual(['first']);
  });

  it('keeps the board working while Discord is down, then retries', async () => {
    const { tool, fake, rows, clock } = await setup();
    vi.mocked(fake.post).mockRejectedValueOnce(new Error('503'));
    vi.mocked(fake.read).mockRejectedValueOnce(new Error('503'));
    expect((await tool('send_message', { text: 'hi' })).isError).toBeUndefined();
    expect(rows[0].state).toBe('pending');
    clock.now += 11_000;
    await tool('read_messages');
    expect(rows[0].state).toBe('sent');
  });

  it('works with no Discord at all', async () => {
    const { tool, rows, request } = await setup({ discord: false });
    await tool('send_message', { text: 'hi' });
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

describe('MCP protocol', () => {
  it('answers the handshake, notifications and unknown methods', async () => {
    const { request } = await setup();
    const rpc = (body: object) => request('POST', '/mcp', AGENT, { jsonrpc: '2.0', ...body });
    const init = await (await rpc({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } })).json();
    expect(init.result).toMatchObject({ protocolVersion: '2025-06-18', capabilities: { tools: {} } });
    expect((await rpc({ method: 'notifications/initialized' })).status).toBe(202);
    expect((await (await rpc({ id: 2, method: 'nope' })).json()).error.code).toBe(-32601);
    expect((await request('GET', '/mcp', AGENT)).status).toBe(405);
  });
});

it('reads image types from the bytes and keeps names on one line', () => {
  expect(imageType(PNG)).toBe('image/png');
  expect(imageType(new TextEncoder().encode('<html>'))).toBeNull();
  expect(discordText('A**\nB', 'hi')).toBe('**AB**\nhi');
});
