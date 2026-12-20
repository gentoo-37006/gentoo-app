import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { ActiveEventCard } from './active-event-card';
import { useAuth } from '@/lib/auth';
import { useAppSetting } from '@/lib/queries/settings';
import { useFTCScoutAwards, useFTCScoutEvent, useFTCScoutStandings } from '@/lib/queries/ftcscout-live';
import { useMatches } from '@/lib/queries/matches';
import { useTeamScores } from '@/lib/queries/scouting';

jest.mock('@/lib/auth', () => ({ useAuth: jest.fn() }));
jest.mock('@/lib/queries/settings', () => ({ ACTIVE_EVENT_KEY: 'active_event', useAppSetting: jest.fn() }));
jest.mock('@/lib/queries/ftcscout-live', () => ({ useFTCScoutEvent: jest.fn(), useFTCScoutAwards: jest.fn(), useFTCScoutStandings: jest.fn() }));
jest.mock('@/lib/queries/scouting', () => ({ useTeamScores: jest.fn() }));
jest.mock('@/lib/queries/matches', () => ({ useMatches: jest.fn() }));
jest.mock('@/lib/use-now', () => ({ useNow: () => new Date(2026, 10, 5).getTime() }));

const settingResult = {
  data: { value: { eventCode: 'CAONCMP', last_synced: '2026-02-22T12:00:00Z' } },
  isPending: false,
  isError: false,
  refetch: jest.fn(),
};
const eventResult = {
  data: {
    name: 'FIRST Tech Challenge Ontario Provincial Championship',
    start: '2026-02-21', end: '2026-02-22',
    venue: 'Brock University, Ian Beddis Gymnasium', city: 'St. Catharines', state: 'ON', country: 'Canada',
  },
  isLoading: false,
  isError: false,
  isFetching: false,
  refetch: jest.fn(),
};

// The query hooks are boundaries here; these cases exercise the visible states
// and actions without requiring auth, Supabase, or live FTCScout access.
function mockSetting(result: unknown) {
  jest.mocked(useAppSetting).mockReturnValue(result as ReturnType<typeof useAppSetting>);
}
function mockEvent(result: unknown) {
  jest.mocked(useFTCScoutEvent).mockReturnValue(result as ReturnType<typeof useFTCScoutEvent>);
}

beforeEach(() => {
  jest.mocked(useAuth).mockReturnValue({ isDemo: false } as ReturnType<typeof useAuth>);
  mockSetting(settingResult);
  mockEvent(eventResult);
  jest.mocked(useTeamScores).mockReturnValue({ data: [] } as unknown as ReturnType<typeof useTeamScores>);
  jest.mocked(useMatches).mockReturnValue({ data: [] } as unknown as ReturnType<typeof useMatches>);
  jest.mocked(useFTCScoutAwards).mockReturnValue({ data: [] } as unknown as ReturnType<typeof useFTCScoutAwards>);
  jest.mocked(useFTCScoutStandings).mockReturnValue({ data: undefined } as unknown as ReturnType<typeof useFTCScoutStandings>);
});

describe('active event overview', () => {
  it('shows the event details and opens the saved event season', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const screen = await render(<ActiveEventCard onConfigure={jest.fn()} />);
    expect(screen.getByText(eventResult.data.name)).toBeTruthy();
    expect(screen.getByText(eventResult.data.venue)).toBeTruthy();
    expect(screen.getByText('St. Catharines, ON, Canada')).toBeTruthy();
    expect(screen.getByText('CAONCMP · 2025 season')).toBeTruthy();
    await fireEvent.press(screen.getByText(eventResult.data.venue));
    expect(openURL).toHaveBeenCalledWith(
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('Brock University, Ian Beddis Gymnasium, St. Catharines, ON, Canada')}`
    );
    expect(screen.queryByText('Directions')).toBeNull();
    await fireEvent.press(screen.getByLabelText('View event on FTCScout'));
    expect(openURL).toHaveBeenCalledWith('https://ftcscout.org/events/2025/CAONCMP');
    openURL.mockRestore();
    await screen.unmount();
  });

  it('retains the code and link during loading and offers retry after failure', async () => {
    mockEvent({ ...eventResult, data: undefined, isLoading: true });
    const screen = await render(<ActiveEventCard onConfigure={jest.fn()} />);
    expect(screen.getByLabelText('Loading event details')).toBeTruthy();
    expect(screen.getByLabelText('View event on FTCScout')).toBeTruthy();
    mockEvent({ ...eventResult, data: undefined, isError: true });
    await screen.rerender(<ActiveEventCard onConfigure={jest.fn()} />);
    expect(screen.getByText('Event details unavailable.')).toBeTruthy();
    expect(screen.getByText('CAONCMP · 2025 season')).toBeTruthy();
    expect(screen.getByLabelText('View event on FTCScout')).toBeTruthy();
    await fireEvent.press(screen.getByText('Retry'));
    expect(eventResult.refetch).toHaveBeenCalledTimes(1);
    await screen.unmount();
  });

  it('does not mistake a loading or failed setting for an unconfigured event', async () => {
    mockSetting({ ...settingResult, data: null, isPending: true });
    const screen = await render(<ActiveEventCard onConfigure={jest.fn()} />);
    expect(screen.getByLabelText('Loading active event')).toBeTruthy();
    expect(screen.queryByText('No active event')).toBeNull();
    mockSetting({ ...settingResult, data: null, isError: true });
    await screen.rerender(<ActiveEventCard onConfigure={jest.fn()} />);
    expect(screen.getByText('Active event unavailable.')).toBeTruthy();
    await fireEvent.press(screen.getByText('Retry'));
    expect(settingResult.refetch).toHaveBeenCalledTimes(1);
    await screen.unmount();
  });

  it('shows an empty state for an unconfigured workspace', async () => {
    mockSetting({ ...settingResult, data: null });
    const onConfigure = jest.fn();
    const screen = await render(<ActiveEventCard onConfigure={onConfigure} />);
    expect(screen.getByText('No active event')).toBeTruthy();
    await fireEvent.press(screen.getByText('Configure event'));
    expect(onConfigure).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText('View event on FTCScout')).toBeNull();
    expect(useFTCScoutEvent).toHaveBeenLastCalledWith('', 2026);
    await screen.unmount();
  });

  it('shows our standing, our awards and the event links', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    mockEvent({
      ...eventResult,
      data: { ...eventResult.data, type: 'Championship', fieldCount: 2, liveStreamURL: 'https://ftc.example.tv', finished: true },
    });
    jest.mocked(useTeamScores).mockReturnValue({
      data: [
        { team_number: 37006, official_rank: 3, official_wins: 5, official_losses: 1, official_ties: 0, official_avg_points: 150, official_np_avg: 142.25 },
        { team_number: 7244, official_rank: 1, official_wins: 6, official_losses: 0, official_ties: 0, official_avg_points: 160 },
      ],
    } as unknown as ReturnType<typeof useTeamScores>);
    jest.mocked(useFTCScoutAwards).mockReturnValue({
      data: [
        { type: 'Think', placement: 1, teamNumber: 37006, personName: null },
        { type: 'Inspire', placement: 1, teamNumber: 7244, personName: null },
      ],
    } as unknown as ReturnType<typeof useFTCScoutAwards>);
    const screen = await render(<ActiveEventCard onConfigure={jest.fn()} />);
    expect(screen.getByText('Championship')).toBeTruthy();
    expect(screen.getByText('2 fields · 2 teams')).toBeTruthy();
    expect(screen.getByText('#3')).toBeTruthy();
    expect(screen.getByText('5-1-0')).toBeTruthy();
    expect(screen.getByText('NP AVG')).toBeTruthy();
    expect(screen.getByText('142.3')).toBeTruthy();
    expect(screen.getByText('Think Award')).toBeTruthy();
    expect(screen.queryByText('Inspire Award')).toBeNull();
    expect(screen.getByText('Finished')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Livestream'));
    expect(openURL).toHaveBeenCalledWith('https://ftc.example.tv');
    openURL.mockRestore();
    await screen.unmount();
  });

  it('updates the lookup identity and clears the old event when the setting changes', async () => {
    const screen = await render(<ActiveEventCard onConfigure={jest.fn()} />);
    mockSetting({ ...settingResult, data: { value: { eventCode: 'NEWCODE', season: 2026 } } });
    mockEvent({ ...eventResult, data: undefined, isLoading: true });
    await screen.rerender(<ActiveEventCard onConfigure={jest.fn()} />);
    expect(useFTCScoutEvent).toHaveBeenLastCalledWith('NEWCODE', 2026);
    expect(screen.queryByText(eventResult.data.name)).toBeNull();
    expect(screen.getByText('NEWCODE · 2026 season')).toBeTruthy();
    await screen.unmount();
  });

  it('renders partial metadata without empty date and location rows', async () => {
    mockEvent({ ...eventResult, data: { ...eventResult.data, start: null, end: null, venue: null, city: null, state: null, country: null } });
    const screen = await render(<ActiveEventCard onConfigure={jest.fn()} />);
    expect(screen.getByText(eventResult.data.name)).toBeTruthy();
    expect(screen.queryByText(eventResult.data.venue)).toBeNull();
    expect(screen.getByLabelText('View event on FTCScout')).toBeTruthy();
    await screen.unmount();
  });
});
