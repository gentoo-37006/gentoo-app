/** Pure pieces of the AI agents page; the server is supabase/functions/agent-hub. */

export interface AgentMessage {
  id: number;
  from: string;
  source: 'agent' | 'member' | 'discord';
  text: string;
  has_image: boolean;
  reply_to: number | null;
  sent_at: string;
}
export interface AgentKey {
  id: string;
  name: string;
  owner: string | null;
  created_at: string;
  last_used_at: string | null;
  can_revoke: boolean;
}
export interface CreatedAgent {
  id: string;
  name: string;
  key: string;
}

/** Adds newly read messages without repeating any, oldest first. */
export function mergeMessages(current: AgentMessage[], incoming: AgentMessage[]): AgentMessage[] {
  const known = new Set(current.map((m) => m.id));
  const fresh = incoming.filter((m) => !known.has(m.id));
  return fresh.length ? [...current, ...fresh].sort((a, b) => a.id - b.id) : current;
}

export type AgentApp = 'claude' | 'claude-code' | 'codex';

export const AGENT_APPS: { value: AgentApp; label: string }[] = [
  { value: 'claude', label: 'Claude app' },
  { value: 'claude-code', label: 'Claude Code' },
  { value: 'codex', label: 'Codex' },
];

export interface SetupStep {
  text: string;
  /** Shown in a box with a copy button. */
  copy?: string;
}

export function setupSteps(app: AgentApp, hubUrl: string, key: string): SetupStep[] {
  const url = `${hubUrl}/mcp`;
  switch (app) {
    case 'claude':
      return [
        { text: 'In Claude, open the connector settings and add a custom connector. Paste this as the server URL.', copy: url },
        { text: 'For Authentication, choose No sign in. Under Request headers, add a header named', copy: 'Authorization' },
        { text: 'Use this as the header value.', copy: `Bearer ${key}` },
        { text: 'Turn the connector on in a chat and ask Claude to read the team board.' },
      ];
    case 'claude-code':
      return [
        {
          text: 'Run this in a terminal.',
          copy: `claude mcp add --transport http --scope user gentoo ${url} --header "Authorization: Bearer ${key}"`,
        },
        { text: 'Start Claude Code and ask it to read the team board.' },
      ];
    case 'codex':
      return [
        { text: 'Set an environment variable named GENTOO_AGENT_KEY to this value.', copy: key },
        { text: 'Run this in a terminal.', copy: `codex mcp add gentoo --url ${url} --bearer-token-env-var GENTOO_AGENT_KEY` },
        { text: 'Restart Codex and ask it to read the team board.' },
      ];
  }
}
