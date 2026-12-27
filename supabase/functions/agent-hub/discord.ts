// Discord's REST API, called with Kowalski's bot token, so posts come from
// Kowalski without changing or restarting the bot itself.

import type { Discord, DiscordMessage } from './hub.ts';

const API = 'https://discord.com/api/v10';
const MAX_DOWNLOAD = 8 * 1024 * 1024;

interface RawMessage {
  id: string;
  type: number;
  content: string;
  timestamp: string;
  author: { id: string; username: string; global_name?: string | null };
  attachments: { url: string; content_type?: string; size: number }[];
  message_reference?: { message_id?: string };
}

export interface Member {
  name: string;
  discordId: string;
}
const MAX_PINGS = 3;

/**
 * Turns the first "@Full Name" of up to three team members into Discord pings.
 * Only the ids returned here may ping, so @everyone, roles and pasted ids stay text.
 */
export function resolvePings(text: string, members: Member[]): { text: string; users: string[] } {
  const users: string[] = [];
  // Longest first, so "@Max Wang" is never read as "@Max".
  for (const { name, discordId } of [...members].sort((a, b) => b.name.length - a.name.length)) {
    if (users.length === MAX_PINGS) break;
    if (!name.trim() || !/^\d{15,21}$/.test(discordId) || users.includes(discordId)) continue;
    const escaped = name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const next = text.replace(new RegExp(`(?<![\\p{L}\\p{N}@])@${escaped}(?![\\p{L}\\p{N}])`, 'iu'), `<@${discordId}>`);
    if (next === text) continue;
    text = next;
    users.push(discordId);
  }
  return { text, users };
}

export function createDiscord(
  token: string,
  channelId: string,
  members: () => Promise<Member[]> = async () => [],
  fetcher: typeof fetch = fetch
): Discord {
  let selfId: string | null = null;

  async function call(path: string, init: RequestInit = {}): Promise<Response> {
    const res = await fetcher(`${API}${path}`, {
      ...init,
      headers: {
        Authorization: `Bot ${token}`,
        'User-Agent': 'DiscordBot (https://gentoo.ethanyanxu.com, 1.0)',
        ...init.headers,
      },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Discord answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return res;
  }

  return {
    async post(text, { replyTo, image }) {
      // A failed lookup must not hold up the message itself.
      const pings = text.includes('@') ? resolvePings(text, await members().catch(() => [])) : { text, users: [] };
      const payload = {
        content: pings.text,
        // Named team members only, never @everyone or a role.
        allowed_mentions: { parse: [], users: pings.users },
        ...(replyTo ? { message_reference: { message_id: replyTo, fail_if_not_exists: false } } : {}),
      };
      let init: RequestInit;
      if (image) {
        const form = new FormData();
        form.append('payload_json', JSON.stringify(payload));
        form.append('files[0]', new Blob([image.bytes as BlobPart], { type: image.type }), `image.${image.type.split('/')[1]}`);
        init = { method: 'POST', body: form };
      } else {
        init = { method: 'POST', body: JSON.stringify(payload), headers: { 'Content-Type': 'application/json' } };
      }
      return ((await (await call(`/channels/${channelId}/messages`, init)).json()) as { id: string }).id;
    },

    async read(cursor) {
      selfId ??= ((await (await call('/users/@me')).json()) as { id: string }).id;
      const query = cursor ? `limit=100&after=${cursor}` : 'limit=1';
      const raw = (await (await call(`/channels/${channelId}/messages?${query}`)).json()) as RawMessage[];
      return raw
        .sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1))
        .map((m): DiscordMessage => {
          const picture = m.attachments.find((a) => a.content_type?.startsWith('image/') && a.size <= MAX_DOWNLOAD);
          // 0 is a normal message and 19 a reply; the rest are notices such as pins.
          const readable = m.type === 0 || m.type === 19;
          return {
            id: m.id,
            author: m.author.global_name || m.author.username,
            isSelf: m.author.id === selfId,
            text: readable ? m.content : '',
            imageUrl: readable ? (picture?.url ?? null) : null,
            replyTo: m.message_reference?.message_id ?? null,
            createdAt: m.timestamp,
          };
        });
    },

    async download(url) {
      const host = new URL(url).hostname;
      if (host !== 'cdn.discordapp.com' && host !== 'media.discordapp.net') return null;
      const res = await fetcher(url, { signal: AbortSignal.timeout(10_000) });
      if (!res.ok) return null;
      const bytes = new Uint8Array(await res.arrayBuffer());
      return bytes.length <= MAX_DOWNLOAD ? bytes : null;
    },
  };
}
