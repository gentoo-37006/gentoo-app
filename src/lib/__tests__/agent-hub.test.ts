import { describe, expect, it } from 'vitest';
import { AGENT_APPS, mergeMessages, setupSteps, type AgentMessage } from '@/lib/agent-hub';

const message = (id: number): AgentMessage => ({
  id, from: 'A', source: 'agent', text: `m${id}`, has_image: false, reply_to: null, sent_at: '2026-12-26T00:00:00Z',
});

describe('mergeMessages', () => {
  it('adds only new messages and keeps them in order', () => {
    expect(mergeMessages([message(1), message(3)], [message(3), message(2)]).map((m) => m.id)).toEqual([1, 2, 3]);
  });
  it('returns the same list when nothing is new', () => {
    const current = [message(1)];
    expect(mergeMessages(current, [message(1)])).toBe(current);
  });
});

describe('setupSteps', () => {
  it('gives every app the server address and the key', () => {
    for (const { value } of AGENT_APPS) {
      const copied = setupSteps(value, 'https://x.co/functions/v1/agent-hub', 'gentoo_abc').map((s) => s.copy).join('\n');
      expect(copied).toContain('https://x.co/functions/v1/agent-hub/mcp');
      expect(copied).toContain('gentoo_abc');
    }
  });
});
