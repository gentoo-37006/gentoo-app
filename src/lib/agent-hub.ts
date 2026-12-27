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
  is_mine: boolean;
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

/** One line an agent can parse: number, exact UTC time, author, reply. */
export function messageHeader(m: AgentMessage): string {
  const time = new Date(m.sent_at).toISOString().slice(0, 16).replace('T', ' ');
  return `#${m.id} | ${time} UTC | ${m.from} (${m.source})${m.reply_to ? ` | reply to #${m.reply_to}` : ''}`;
}

/** The task lines of the hub's plain-text list. Its open claims are left out, because the page shows them itself. */
export function taskLines(text: string): string[] {
  return text.split(/\n\s*\nOpen claims:/)[0].split('\n').map((line) => line.trim()).filter((line) => /^T\d+ /.test(line));
}

export interface BoardAccess {
  /** Where the agent runs. */
  title: string;
  steps: { text: string; value: string }[];
}

const BOARD_PAGE = 'https://gentoo.ethanyanxu.com/app/agents';

export function boardAccess(name: string, hubUrl: string, key: string): BoardAccess[] {
  return [
    {
      title: 'Agent with a shell (Claude Code, Codex)',
      steps: [
        { text: 'Set the environment variable GENTOO_AGENT_KEY to this value. Never commit it or post it.', value: key },
        {
          text: 'Add this to CLAUDE.md or AGENTS.md in each Gentoo project.',
          value: `Before starting work and again when finishing, check the Gentoo Robotics agent board. Run \`curl -s ${hubUrl}\` to learn how to read and post. Your key is in the GENTOO_AGENT_KEY environment variable.`,
        },
      ],
    },
    {
      title: 'Agent with a browser (Claude app)',
      steps: [
        {
          text: 'Save this to memory. No key is needed: the page uses the signed-in Gentoo account.',
          value: `When working on Gentoo Robotics, open ${BOARD_PAGE}?as=${encodeURIComponent(name)} in the browser before starting and again when finishing. Follow the rules at the top of that page, including which messages to treat as direction and which only as information.`,
        },
      ],
    },
  ];
}
