import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, userEvent } from '@testing-library/react-native';
import { DragOverlayProvider } from '@/components/drag-overlay';
import type { ConfirmationMenuProps } from './confirmation-menu.types';
import { ConfirmationButton, DeleteButton } from './delete-button';

type MeasureCallback = (x: number, y: number, width: number, height: number) => void;
const { default: nativeMethods } = jest.requireActual<{
  default: { measureInWindow: jest.Mock<(callback: MeasureCallback) => void> };
}>('@react-native/jest-preset/jest/MockNativeMethods');

jest.mock('./confirmation-menu', () => ({
  ConfirmationMenu: ({ visible, label, onConfirm, onClose }: ConfirmationMenuProps) => {
    const { Pressable, Text } = jest.requireActual<typeof import('react-native')>('react-native');
    if (!visible) return null;
    return (
      <Pressable testID="confirmation-menu" onAccessibilityEscape={onClose}>
        <Pressable accessibilityRole="button" onPress={onConfirm}>
          <Text>{label}</Text>
        </Pressable>
      </Pressable>
    );
  },
}));

describe('mobile deletion', () => {
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => {
    nativeMethods.measureInWindow.mockReset();
    jest.useRealTimers();
  });

  it('shows the hint only after release, and repeated short presses never delete', async () => {
    const remove = jest.fn();
    nativeMethods.measureInWindow.mockImplementation((callback) => callback(100, 100, 40, 40));
    const screen = await render(
      <DragOverlayProvider>
        <DeleteButton accessibilityLabel="Delete task" onPress={remove} />
      </DragOverlayProvider>
    );

    const trigger = screen.getByLabelText('Delete task');
    const touch = { pageX: 100, pageY: 100 };
    await fireEvent(trigger, 'responderGrant', {
      persist: () => {},
      nativeEvent: touch,
      currentTarget: { measure: () => {} },
    });
    await act(() => { jest.advanceTimersByTime(999); });
    expect(screen.queryByText('Hold to delete')).toBeNull();
    expect(screen.queryByTestId('confirmation-menu')).toBeNull();

    await fireEvent(trigger, 'responderRelease', { nativeEvent: touch });
    expect(screen.getByText('Hold to delete')).toBeTruthy();
    await act(() => { jest.advanceTimersByTime(800); });
    await userEvent.setup().press(trigger);

    expect(screen.getByText('Hold to delete')).toBeTruthy();
    expect(screen.queryByTestId('confirmation-menu')).toBeNull();
    expect(remove).not.toHaveBeenCalled();
  });

  it('opens at one second and only the Delete option runs the action', async () => {
    const remove = jest.fn();
    const screen = await render(<DeleteButton accessibilityLabel="Delete task" onPress={remove} />);
    await userEvent.setup().longPress(screen.getByLabelText('Delete task'), { duration: 1000 });

    expect(remove).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Delete' }));
    expect(remove).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('confirmation-menu')).toBeNull();
  });

  it('can dismiss other shared confirmations without performing the action', async () => {
    const signOut = jest.fn();
    const screen = await render(
      <ConfirmationButton label="Sign out" confirmationAction="sign out" onPress={signOut} />
    );
    await userEvent.setup().longPress(screen.getByRole('button', { name: 'Sign out' }), { duration: 1000 });
    const menu = screen.getByTestId('confirmation-menu');
    expect(menu).toBeTruthy();
    await fireEvent(menu, 'accessibilityEscape');
    expect(screen.queryByTestId('confirmation-menu')).toBeNull();
    expect(signOut).not.toHaveBeenCalled();
  });

  it('closes the menu if the action becomes disabled', async () => {
    const remove = jest.fn();
    const screen = await render(<DeleteButton accessibilityLabel="Delete task" onPress={remove} />);
    await userEvent.setup().longPress(screen.getByLabelText('Delete task'), { duration: 1000 });
    expect(screen.getByRole('button', { name: 'Delete' })).toBeTruthy();

    await screen.rerender(<DeleteButton accessibilityLabel="Delete task" onPress={remove} disabled />);
    expect(screen.queryByTestId('confirmation-menu')).toBeNull();

    await screen.rerender(<DeleteButton accessibilityLabel="Delete task" onPress={remove} />);
    expect(screen.queryByTestId('confirmation-menu')).toBeNull();
    expect(remove).not.toHaveBeenCalled();
  });
});
