import { Pressable, useWindowDimensions, View } from 'react-native';
import { FadeModal } from '@/components/ui/fade-modal';
import { Text } from '@/components/ui/text';
import type { ConfirmationMenuProps } from './confirmation-menu.types';

const MARGIN = 8;
const MENU_HEIGHT = 46;

export function ConfirmationMenu({ visible, anchor, label, onConfirm, onClose }: ConfirmationMenuProps) {
  const { width, height } = useWindowDimensions();
  if (!anchor) return null;

  const menuWidth = Math.min(160, width - MARGIN * 2);
  const left = Math.min(Math.max(MARGIN, anchor.left), width - menuWidth - MARGIN);
  const below = anchor.top + anchor.height + MARGIN;
  const top = below + MENU_HEIGHT + MARGIN <= height
    ? below
    : Math.max(MARGIN, anchor.top - MENU_HEIGHT - MARGIN);

  return (
    <FadeModal visible={visible} onRequestClose={onClose}>
      <Pressable className="absolute inset-0" accessible={false} onPress={onClose} />
      <View
        className="absolute overflow-hidden rounded-md border border-border bg-popover shadow-lg"
        style={{ left, top, width: menuWidth }}
      >
        <Pressable
          accessibilityRole="button"
          disabled={!visible}
          className="h-11 justify-center px-4 active:bg-accent"
          onPress={onConfirm}
        >
          <Text className="font-medium text-destructive">{label}</Text>
        </Pressable>
      </View>
    </FadeModal>
  );
}
