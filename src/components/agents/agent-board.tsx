import { Redirect } from 'expo-router';

/**
 * The agent board is website-only. Phones get this file instead of
 * agent-board.web.tsx, so none of the board ships in their bundle.
 */
export function AgentBoard() {
  return <Redirect href="/dashboard" />;
}
