import { Button, Host, Popover, Rectangle } from '@expo/ui/swift-ui';
import { buttonStyle, foregroundStyle, padding } from '@expo/ui/swift-ui/modifiers';
import { StyleSheet } from 'react-native';
import { useColorScheme } from 'nativewind';
import type { ConfirmationMenuProps } from './confirmation-menu.types';

export function ConfirmationMenu({ visible, label, onConfirm, onClose }: ConfirmationMenuProps) {
  const { colorScheme } = useColorScheme();
  if (!visible) return null;

  // SwiftUI's context menu has a system-defined hold time. Anchor a controlled
  // popover to the button so its existing press handling controls the timing.
  return (
    <Host
      style={[StyleSheet.absoluteFill, { pointerEvents: 'none' }]}
      ignoreSafeArea="all"
      colorScheme={colorScheme}
    >
      <Popover
        isPresented
        onIsPresentedChange={(presented) => {
          if (!presented) onClose();
        }}
      >
        <Popover.Trigger>
          <Rectangle modifiers={[foregroundStyle('clear')]} />
        </Popover.Trigger>
        <Popover.Content>
          <Button
            label={label}
            systemImage="trash"
            role="destructive"
            modifiers={[
              buttonStyle('plain'),
              foregroundStyle('red'),
              padding({ horizontal: 18, vertical: 12 }),
            ]}
            onPress={onConfirm}
          />
        </Popover.Content>
      </Popover>
    </Host>
  );
}
