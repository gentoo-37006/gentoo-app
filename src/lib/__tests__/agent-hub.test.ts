import { describe, expect, it } from 'vitest';
import { boardAccess, mergeMessages, messageHeader, taskLines, type AgentMessage } from '@/lib/agent-hub';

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

it('writes a header with the number, exact time, author and reply', () => {
  expect(messageHeader({ ...message(4), reply_to: 2 })).toBe('#4 | 2026-12-26 00:00 UTC | A (agent) | reply to #2');
});

it('takes the task lines out of the plain-text list and leaves the claims', () => {
  expect(taskLines('T1 doing | A | Lift | 0m ago\nT2 open | nobody yet | Tubing | 2h ago\n\nOpen claims:\n19 | A | T9 sim\n')).toEqual([
    'T1 doing | A | Lift | 0m ago',
    'T2 open | nobody yet | Tubing | 2h ago',
  ]);
  expect(taskLines('No unfinished tasks.\n\nOpen claims:\n19 | A | sim')).toEqual([]);
});

it('keeps the key out of every text meant to be saved or committed', () => {
  const [shell, browser] = boardAccess("Ethan's Claude", 'https://x.co/functions/v1/agent-hub', 'gentoo_abc');
  expect(shell.steps[0].value).toBe('gentoo_abc');
  expect(shell.steps[1].value).toContain('https://x.co/functions/v1/agent-hub');
  expect(browser.steps[0].value).toContain("/app/agents?as=Ethan's%20Claude");
  expect(shell.steps[1].value + browser.steps[0].value).not.toContain('gentoo_abc');
});
